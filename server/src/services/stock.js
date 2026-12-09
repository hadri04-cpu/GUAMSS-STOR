/**
 * Enjin pergerakan stok GUAMSS e-STOR.
 *
 * Prinsip:
 *  - Setiap perubahan baki direkod sebagai satu baris `stock_transactions` (lejar kekal, tidak boleh diubah).
 *  - Baris `stock_items` dikunci (SELECT ... FOR UPDATE) sebelum dikemas kini supaya transaksi serentak
 *    diproses satu demi satu dan baki tidak menjadi negatif.
 *  - Baki akhir = Baki awal + Jumlah penerimaan - Jumlah pengeluaran (± pelarasan).
 *  - Kaedah penilaian: PURATA (purata wajaran bergerak) atau FIFO (masuk dahulu keluar dahulu),
 *    boleh ditetapkan pada peringkat stor atau setiap item.
 */
const { conflict, bad, notFound } = require('../errors');
const { round } = require('../validate');
const { notifyRoles } = require('./notify');

const VALUATION_METHODS = ['PURATA', 'FIFO'];

async function getSettings(client) {
  const { rows } = await client.query('SELECT * FROM store_settings WHERE id=1');
  return rows[0] || { valuation_method: 'PURATA' };
}

async function lockItem(client, itemId) {
  const { rows } = await client.query('SELECT * FROM stock_items WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [itemId]);
  if (!rows[0]) throw notFound(`Stok (ID ${itemId}) tidak dijumpai`);
  return rows[0];
}

/** Kunci beberapa item mengikut susunan ID (elak deadlock). */
async function lockItems(client, itemIds) {
  const ids = [...new Set(itemIds.map(Number))].sort((a, b) => a - b);
  const map = new Map();
  for (const id of ids) map.set(id, await lockItem(client, id));
  return map;
}

async function assertPeriodOpen(client, dateStr) {
  const year = parseInt(dateStr.slice(0, 4), 10);
  const { rows } = await client.query('SELECT status FROM financial_periods WHERE year=$1', [year]);
  if (rows[0] && rows[0].status === 'DITUTUP') {
    throw conflict(`Tahun kewangan ${year} telah ditutup. Transaksi bertarikh ${dateStr} tidak dibenarkan.`);
  }
}

function methodFor(item, settings) {
  return item.valuation_method || settings.valuation_method || 'PURATA';
}

async function insertTxn(client, item, t) {
  const { rows } = await client.query(
    `INSERT INTO stock_transactions(item_id, txn_date, txn_type, direction, qty, unit_cost, total_value,
        balance_qty, balance_value, ref_type, ref_id, ref_no, party, notes, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING *`,
    [item.id, t.date, t.txnType, t.direction, t.qty, t.unitCost, t.totalValue,
      t.balanceQty, t.balanceValue, t.refType || null, t.refId || null, t.refNo || null,
      t.party || null, t.notes || null, t.userId || null]);
  return rows[0];
}

async function updateItemBalance(client, item, qty, value) {
  await client.query(
    'UPDATE stock_items SET current_qty=$2, current_value=$3, version=version+1, updated_at=now() WHERE id=$1',
    [item.id, qty, value]);
  item.current_qty = qty;
  item.current_value = value;
}

/**
 * Stok masuk (penerimaan, baki awal, pelarasan tambah, pembatalan pengeluaran).
 * `item` mestilah baris yang telah dikunci.
 */
async function postIn(client, item, { qty, unitCost, totalValue: fixedTotal, date, txnType, refType, refId, refNo, party, notes, userId, lotSource }) {
  if (!(qty > 0)) throw bad('Kuantiti mestilah melebihi 0');
  if (unitCost < 0) throw bad('Harga seunit tidak boleh negatif');
  await assertPeriodOpen(client, date);
  const totalValue = fixedTotal !== undefined && fixedTotal !== null ? round(fixedTotal) : round(qty * unitCost);
  const newQty = round(item.current_qty + qty, 3);
  const newValue = round(item.current_value + totalValue);
  await client.query(
    `INSERT INTO stock_lots(item_id, source_type, source_id, received_date, qty_in, qty_remaining, unit_cost)
     VALUES ($1,$2,$3,$4,$5,$5,$6)`,
    [item.id, lotSource || txnType, refId || null, date, qty, unitCost]);
  await updateItemBalance(client, item, newQty, newValue);
  return insertTxn(client, item, {
    date, txnType, direction: 1, qty, unitCost, totalValue, balanceQty: newQty, balanceValue: newValue,
    refType, refId, refNo, party, notes, userId,
  });
}

/** Ambil kuantiti daripada lot (FIFO). `preferLot` digunakan semasa membatalkan penerimaan tertentu. */
async function consumeLots(client, itemId, qty, preferLot) {
  const { rows: lots } = await client.query(
    `SELECT * FROM stock_lots WHERE item_id=$1 AND qty_remaining > 0
     ORDER BY (CASE WHEN source_type=$2 AND source_id=$3 THEN 0 ELSE 1 END), received_date, id FOR UPDATE`,
    [itemId, preferLot ? preferLot.sourceType : '', preferLot ? preferLot.sourceId : 0]);
  let remaining = qty;
  let cost = 0;
  for (const lot of lots) {
    if (remaining <= 0) break;
    const take = Math.min(lot.qty_remaining, remaining);
    await client.query('UPDATE stock_lots SET qty_remaining = qty_remaining - $2 WHERE id=$1', [lot.id, take]);
    cost += take * lot.unit_cost;
    remaining = round(remaining - take, 3);
  }
  return { cost: round(cost), shortfall: remaining };
}

/**
 * Stok keluar (pengeluaran, pelarasan kurang, pembatalan penerimaan).
 * Menghalang baki negatif. Mengembalikan transaksi lejar (termasuk kos seunit yang digunakan).
 */
async function postOut(client, item, { qty, date, txnType, refType, refId, refNo, party, notes, userId, fixedUnitCost, preferLot }, settings) {
  if (!(qty > 0)) throw bad('Kuantiti mestilah melebihi 0');
  await assertPeriodOpen(client, date);
  if (qty > item.current_qty + 1e-9) {
    throw conflict(`Baki stok tidak mencukupi bagi "${item.name}". Baki tersedia: ${item.current_qty} ${item.unit}, diminta: ${qty}.`,
      { item_id: item.id, available: item.current_qty, requested: qty });
  }
  await assertHistoricalAvailability(client, item, qty, date);
  settings = settings || (await getSettings(client));
  const method = methodFor(item, settings);
  const lotResult = await consumeLots(client, item.id, qty, preferLot);

  let totalValue;
  const newQty = round(item.current_qty - qty, 3);
  if (newQty === 0) {
    totalValue = item.current_value; // keluarkan semua nilai baki, elak baki sen tergantung
  } else if (fixedUnitCost !== undefined && fixedUnitCost !== null) {
    totalValue = round(qty * fixedUnitCost);
  } else if (method === 'FIFO' && lotResult.shortfall === 0) {
    totalValue = lotResult.cost;
  } else {
    const avg = item.current_qty > 0 ? item.current_value / item.current_qty : 0;
    totalValue = round(qty * avg);
  }
  totalValue = Math.min(totalValue, item.current_value);
  const newValue = round(item.current_value - totalValue);
  const unitCost = round(totalValue / qty);
  const before = item.current_qty;
  await updateItemBalance(client, item, newQty, newValue);
  const txn = await insertTxn(client, item, {
    date, txnType, direction: -1, qty, unitCost, totalValue, balanceQty: newQty, balanceValue: newValue,
    refType, refId, refNo, party, notes, userId,
  });
  await checkLevels(client, item, before);
  return txn;
}

/**
 * Transaksi keluar bertarikh lampau mesti tidak menjadikan baki negatif pada mana-mana tarikh.
 * Contoh: terima 100 pada 1 Mac, keluar 50 bertarikh 1 Feb -> ditolak kerana baki pada 1 Feb ialah 0.
 * Baki dikira mengikut tarikh transaksi (bukan susunan rekod), jadi transaksi baharu pada tarikh D
 * mengurangkan baki pada D dan semua tarikh selepasnya.
 */
async function assertHistoricalAvailability(client, item, qty, dateStr) {
  const { rows: [r] } = await client.query(
    `SELECT
       COALESCE((SELECT SUM(direction*qty) FROM stock_transactions WHERE item_id=$1 AND txn_date <= $2::date), 0) AS asof,
       (SELECT MIN(bal) FROM (
          SELECT txn_date, SUM(direction*qty) OVER (ORDER BY txn_date, id) AS bal FROM stock_transactions WHERE item_id=$1
        ) x WHERE txn_date > $2::date) AS later_min`,
    [item.id, dateStr]);
  const available = Math.min(r.asof, r.later_min === null ? Infinity : r.later_min);
  if (qty > available + 1e-9) {
    const shown = Math.max(0, round(available, 3));
    throw conflict(
      `Baki stok "${item.name}" pada ${dateStr} dan selepasnya tidak mencukupi. Maksimum boleh dikeluarkan pada tarikh ini: ${shown} ${item.unit}, diminta: ${qty}. ` +
      'Gunakan tarikh selepas penerimaan berkaitan.',
      { item_id: item.id, available: shown, requested: qty, date: dateStr });
  }
}

/** Hantar amaran apabila baki melintasi paras minimum atau habis. */
async function checkLevels(client, item, beforeQty) {
  const link = `/stok/${item.id}`;
  if (item.current_qty <= 0 && beforeQty > 0) {
    await notifyRoles(client, ['PENYELARAS', 'ADMIN'], {
      type: 'STOK_HABIS', title: `Stok habis: ${item.name}`,
      message: `Baki stok ${item.name} (${item.stock_code}) kini 0 ${item.unit}.`, link,
    });
  } else if (item.min_level > 0 && item.current_qty <= item.min_level && beforeQty > item.min_level) {
    await notifyRoles(client, ['PENYELARAS', 'ADMIN'], {
      type: 'STOK_MINIMUM', title: `Stok mencapai paras minimum: ${item.name}`,
      message: `Baki ${item.current_qty} ${item.unit} (paras minimum ${item.min_level}).`, link,
    });
  }
}

module.exports = {
  VALUATION_METHODS, getSettings, lockItem, lockItems, postIn, postOut, assertPeriodOpen, methodFor,
};

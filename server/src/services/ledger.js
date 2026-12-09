/**
 * Pengiraan kedudukan stok berdasarkan lejar transaksi.
 * Baki akhir = Baki bawa hadapan + Penerimaan - Pengeluaran ± Pelarasan
 *  - Bawa hadapan: semua transaksi sebelum tarikh mula + baki awal pendaftaran dalam tempoh
 *  - Penerimaan bersih: TERIMAAN - BATAL_TERIMAAN
 *  - Pengeluaran bersih: KELUARAN - BATAL_KELUARAN
 *  - Pelarasan bersih: PELARASAN_TAMBAH - PELARASAN_KURANG
 */
const { query } = require('../db');
const { round } = require('../validate');

function quarterRange(year, q) {
  const startMonth = (q - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const lastDay = new Date(Date.UTC(year, endMonth, 0)).getUTCDate();
  return { from: `${year}-${String(startMonth).padStart(2, '0')}-01`, to: `${year}-${String(endMonth).padStart(2, '0')}-${lastDay}` };
}

const agg = (cond, expr) => `COALESCE(SUM(CASE WHEN ${cond} THEN ${expr} END),0)`;

async function positionByItem({ from, to, categoryId, itemId, includeInactive = true }) {
  const params = [from, to];
  let where = 'i.deleted_at IS NULL';
  if (categoryId) { params.push(categoryId); where += ` AND i.category_id=$${params.length}`; }
  if (itemId) { params.push(itemId); where += ` AND i.id=$${params.length}`; }
  if (!includeInactive) where += ` AND i.status='AKTIF'`;
  const inRange = `t.txn_date BETWEEN $1::date AND $2::date`;
  const bf = `(t.txn_date < $1::date OR (t.txn_type='BAKI_AWAL' AND ${inRange}))`;
  const typ = (type) => `${inRange} AND t.txn_type='${type}'`;
  const sql = `
    SELECT i.id, i.reg_no, i.card_no, i.stock_code, i.name, i.description, i.unit, i.status, i.min_level, i.category_id,
           c.name AS category_name, i.current_qty, i.current_value,
      ${agg(bf, 't.direction*t.qty')} AS bf_qty, ${agg(bf, 't.direction*t.total_value')} AS bf_value,
      ${agg(typ('TERIMAAN'), 't.qty')} - ${agg(typ('BATAL_TERIMAAN'), 't.qty')} AS in_qty,
      ${agg(typ('TERIMAAN'), 't.total_value')} - ${agg(typ('BATAL_TERIMAAN'), 't.total_value')} AS in_value,
      ${agg(typ('KELUARAN'), 't.qty')} - ${agg(typ('BATAL_KELUARAN'), 't.qty')} AS out_qty,
      ${agg(typ('KELUARAN'), 't.total_value')} - ${agg(typ('BATAL_KELUARAN'), 't.total_value')} AS out_value,
      ${agg(`${inRange} AND t.txn_type LIKE 'PELARASAN_%'`, 't.direction*t.qty')} AS adj_qty,
      ${agg(`${inRange} AND t.txn_type LIKE 'PELARASAN_%'`, 't.direction*t.total_value')} AS adj_value
    FROM stock_items i JOIN stock_categories c ON c.id=i.category_id
    LEFT JOIN stock_transactions t ON t.item_id=i.id AND t.txn_date <= $2::date
    WHERE ${where}
    GROUP BY i.id, c.name ORDER BY c.name, i.name`;
  const { rows } = await query(sql, params);
  return rows.map((r) => ({
    ...r,
    close_qty: round(r.bf_qty + r.in_qty - r.out_qty + r.adj_qty, 3),
    close_value: round(r.bf_value + r.in_value - r.out_value + r.adj_value, 2),
  }));
}

/** Kedudukan stok tahunan dengan pecahan suku tahun (asas KEW.PS-14 & laporan suku tahunan). */
async function yearlyPosition(year, opts = {}) {
  const yearRows = await positionByItem({ from: `${year}-01-01`, to: `${year}-12-31`, ...opts });
  const quarters = [];
  for (let q = 1; q <= 4; q++) {
    const r = quarterRange(year, q);
    quarters.push(new Map((await positionByItem({ ...r, ...opts })).map((x) => [x.id, x])));
  }
  return yearRows.map((r) => {
    const qs = quarters.map((m) => m.get(r.id));
    const avgInv = (r.bf_value + r.close_value) / 2;
    return {
      ...r,
      quarters: qs.map((x) => ({ in_qty: x.in_qty, in_value: x.in_value, out_qty: x.out_qty, out_value: x.out_value,
        adj_qty: x.adj_qty, close_qty: x.close_qty, close_value: x.close_value })),
      // Kadar pusingan stok = Nilai pengeluaran setahun / Purata nilai stok (awal + akhir) / 2
      turnover: avgInv > 0 ? round(r.out_value / avgInv, 2) : null,
    };
  });
}

module.exports = { positionByItem, yearlyPosition, quarterRange };

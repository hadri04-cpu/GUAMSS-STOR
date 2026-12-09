const { str, num, int, date, oneOf, today, round } = require('../validate');
const { bad, conflict } = require('../errors');
const { nextNumber } = require('./numbering');
const { postIn, VALUATION_METHODS } = require('./stock');
const { audit } = require('./audit');

function parseItem(b) {
  const d = {
    name: str(b.name, 'Nama stok', { required: true, max: 200 }),
    description: str(b.description, 'Perihal stok', { max: 2000 }),
    card_no: str(b.card_no, 'No. kad stok', { max: 60 }),
    stock_code: str(b.stock_code, 'No. kod stok', { required: true, max: 60 }),
    stock_group: str(b.stock_group, 'Kumpulan stok', { max: 60 }),
    category_id: int(b.category_id, 'Kategori stok', { required: true }),
    unit: str(b.unit, 'Unit pengukuran', { required: true, max: 60 }),
    movement_type: str(b.movement_type, 'Jenis pergerakan', { max: 60 }),
    location_id: int(b.location_id, 'Lokasi penyimpanan'),
    warehouse: str(b.warehouse, 'Gudang/Seksyen', { max: 100 }),
    row_no: str(b.row_no, 'Baris', { max: 20 }),
    rack_no: str(b.rack_no, 'Rak', { max: 20 }),
    level_no: str(b.level_no, 'Tingkat', { max: 20 }),
    bin_no: str(b.bin_no, 'Petak', { max: 20 }),
    max_level: num(b.max_level, 'Paras maksimum', { min: 0 }) || 0,
    reorder_level: num(b.reorder_level, 'Paras menokok', { min: 0 }) || 0,
    min_level: num(b.min_level, 'Paras minimum', { min: 0 }) || 0,
    valuation_method: oneOf(b.valuation_method || null, 'Kaedah penilaian', VALUATION_METHODS),
    is_requestable: b.is_requestable !== false && b.is_requestable !== 'false',
    status: oneOf(b.status || 'AKTIF', 'Status', ['AKTIF', 'TIDAK_AKTIF']),
  };
  if (d.max_level > 0 && d.min_level > d.max_level) throw bad('Paras minimum tidak boleh melebihi paras maksimum');
  if (d.max_level > 0 && d.reorder_level > d.max_level) throw bad('Paras menokok tidak boleh melebihi paras maksimum');
  return d;
}

const COLS = ['name', 'description', 'card_no', 'stock_code', 'stock_group', 'category_id', 'unit', 'movement_type', 'location_id',
  'warehouse', 'row_no', 'rack_no', 'level_no', 'bin_no', 'max_level', 'reorder_level', 'min_level', 'valuation_method',
  'is_requestable', 'status'];

/** Daftar stok baharu termasuk baki awal (jika ada). Mesti dipanggil dalam transaksi. */
async function createItem(client, req, body) {
  const d = parseItem(body);
  const openingQty = num(body.opening_qty, 'Kuantiti baki awal', { min: 0 }) || 0;
  const openingValue = num(body.opening_value, 'Nilai baki awal (RM)', { min: 0 }) || 0;
  const openingDate = date(body.opening_date, 'Tarikh baki awal', { notFuture: true }) || today();
  if (openingQty === 0 && openingValue > 0) throw bad('Nilai baki awal memerlukan kuantiti baki awal');

  const dup = await client.query('SELECT 1 FROM stock_items WHERE lower(stock_code)=lower($1)', [d.stock_code]);
  if (dup.rowCount) throw conflict(`No. kod stok "${d.stock_code}" telah digunakan`);
  const cat = await client.query('SELECT 1 FROM stock_categories WHERE id=$1 AND deleted_at IS NULL', [d.category_id]);
  if (!cat.rowCount) throw bad('Kategori stok tidak sah');

  const regNo = await nextNumber(client, 'STK', 0, 5);
  if (!d.card_no) d.card_no = regNo;
  const { rows: [item] } = await client.query(
    `INSERT INTO stock_items(reg_no, ${COLS.join(',')}, opening_qty, opening_value, created_by)
     VALUES ($1, ${COLS.map((_, i) => `$${i + 2}`).join(',')}, $${COLS.length + 2}, $${COLS.length + 3}, $${COLS.length + 4}) RETURNING *`,
    [regNo, ...COLS.map((k) => d[k]), openingQty, openingValue, req.user.id]);

  if (openingQty > 0) {
    const unitCost = round(openingValue / openingQty);
    await postIn(client, item, {
      qty: openingQty, unitCost, totalValue: openingValue, date: openingDate, txnType: 'BAKI_AWAL', refType: 'DAFTAR', refId: item.id,
      refNo: regNo, notes: 'Baki awal semasa pendaftaran stok', userId: req.user.id, lotSource: 'BAKI_AWAL',
    });
    await client.query(
      `INSERT INTO stock_opening_balances(item_id, year, qty, value, source) VALUES ($1,$2,$3,$4,'DAFTAR')
       ON CONFLICT (item_id, year) DO NOTHING`, [item.id, parseInt(openingDate.slice(0, 4), 10), openingQty, openingValue]);
  }
  await audit(client, req, { action: 'DAFTAR_STOK', entity: 'stock_items', entityId: item.id, refNo: regNo, after: item });
  return item;
}

module.exports = { parseItem, createItem, COLS };

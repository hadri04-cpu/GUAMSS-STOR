const express = require('express');
const multer = require('multer');
const ExcelJS = require('exceljs');
const { query, tx } = require('../db');
const { requireAuth, requireRole, isStaff } = require('../middleware/auth');
const { int, str } = require('../validate');
const { bad, notFound, conflict } = require('../errors');
const { audit } = require('../services/audit');
const { parseItem, createItem, COLS } = require('../services/items');
const { sendWorkbook } = require('../docs/xlsx');

const router = express.Router();
router.use(requireAuth);

const BASE = `SELECT i.*, c.name AS category_name, c.code AS category_code, l.name AS location_name
  FROM stock_items i JOIN stock_categories c ON c.id=i.category_id LEFT JOIN stock_locations l ON l.id=i.location_id
  WHERE i.deleted_at IS NULL`;

function levelStatus(i) {
  if (i.current_qty <= 0) return 'HABIS';
  if (i.min_level > 0 && i.current_qty <= i.min_level) return 'MINIMUM';
  if (i.reorder_level > 0 && i.current_qty <= i.reorder_level) return 'MENOKOK';
  return 'NORMAL';
}

function buildFilter(q, staff) {
  const params = [];
  let sql = BASE;
  if (!staff) sql += ` AND i.status='AKTIF' AND i.is_requestable`;
  if (q.q) { params.push(`%${q.q}%`); sql += ` AND (i.name ILIKE $${params.length} OR i.stock_code ILIKE $${params.length} OR i.reg_no ILIKE $${params.length} OR i.description ILIKE $${params.length})`; }
  if (q.category_id) { params.push(parseInt(q.category_id, 10)); sql += ` AND i.category_id=$${params.length}`; }
  if (q.location_id) { params.push(parseInt(q.location_id, 10)); sql += ` AND i.location_id=$${params.length}`; }
  if (q.status && staff) { params.push(q.status); sql += ` AND i.status=$${params.length}`; }
  if (q.level === 'MINIMUM') sql += ' AND i.min_level > 0 AND i.current_qty <= i.min_level AND i.current_qty > 0';
  if (q.level === 'HABIS') sql += ' AND i.current_qty <= 0';
  sql += ' ORDER BY i.name';
  return { sql, params };
}

const PUBLIC_FIELDS = ['id', 'reg_no', 'name', 'description', 'stock_code', 'unit', 'category_id', 'category_name', 'current_qty', 'status'];

router.get('/', async (req, res) => {
  const staff = isStaff(req.user);
  const { sql, params } = buildFilter(req.query, staff);
  const { rows } = await query(sql, params);
  res.json(rows.map((r) => {
    const out = staff ? r : Object.fromEntries(PUBLIC_FIELDS.map((k) => [k, r[k]]));
    out.level_status = levelStatus(r);
    return out;
  }));
});

router.get('/export', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const { sql, params } = buildFilter(req.query, true);
  const { rows } = await query(sql, params);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Senarai Stok');
  ws.columns = [
    { header: 'No. Daftar', key: 'reg_no', width: 14 }, { header: 'Nama Stok', key: 'name', width: 34 },
    { header: 'Perihal', key: 'description', width: 30 }, { header: 'No. Kad', key: 'card_no', width: 14 },
    { header: 'Kod Stok', key: 'stock_code', width: 16 }, { header: 'Kumpulan', key: 'stock_group', width: 16 },
    { header: 'Kategori', key: 'category_code', width: 14 }, { header: 'Unit', key: 'unit', width: 10 },
    { header: 'Jenis Pergerakan', key: 'movement_type', width: 16 }, { header: 'Lokasi', key: 'location_name', width: 18 },
    { header: 'Gudang', key: 'warehouse', width: 12 }, { header: 'Baris', key: 'row_no', width: 8 }, { header: 'Rak', key: 'rack_no', width: 8 },
    { header: 'Tingkat', key: 'level_no', width: 8 }, { header: 'Petak', key: 'bin_no', width: 8 },
    { header: 'Paras Maksimum', key: 'max_level', width: 12 }, { header: 'Paras Menokok', key: 'reorder_level', width: 12 },
    { header: 'Paras Minimum', key: 'min_level', width: 12 }, { header: 'Baki Semasa', key: 'current_qty', width: 12 },
    { header: 'Nilai Semasa (RM)', key: 'current_value', width: 16 }, { header: 'Status', key: 'status', width: 12 },
  ];
  rows.forEach((r) => ws.addRow(r));
  ws.getRow(1).font = { bold: true };
  ws.getColumn('current_value').numFmt = '#,##0.00';
  await sendWorkbook(res, wb, 'senarai-stok.xlsx');
});

// Templat import
const IMPORT_HEADERS = ['Nama Stok', 'Perihal', 'No Kad', 'Kod Stok', 'Kumpulan', 'Kategori', 'Unit', 'Jenis Pergerakan', 'Lokasi',
  'Gudang', 'Baris', 'Rak', 'Tingkat', 'Petak', 'Paras Maksimum', 'Paras Menokok', 'Paras Minimum', 'Kuantiti Baki Awal', 'Nilai Baki Awal (RM)'];
const IMPORT_KEYS = ['name', 'description', 'card_no', 'stock_code', 'stock_group', 'category', 'unit', 'movement_type', 'location',
  'warehouse', 'row_no', 'rack_no', 'level_no', 'bin_no', 'max_level', 'reorder_level', 'min_level', 'opening_qty', 'opening_value'];

router.get('/import/template', requireRole('ADMIN', 'PENYELARAS'), async (_req, res) => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Stok');
  ws.addRow(IMPORT_HEADERS).font = { bold: true };
  ws.columns.forEach((c) => { c.width = 18; });
  const info = wb.addWorksheet('Panduan');
  [['Panduan Import Stok GUAMSS e-STOR'], ['Lajur wajib: Nama Stok, Kod Stok, Kategori (kod atau nama kategori sedia ada), Unit.'],
    ['Kategori atau lokasi yang belum wujud akan didaftarkan secara automatik.'], ['Kod Stok mesti unik.'],
    ['Nilai Baki Awal ialah jumlah nilai (RM) bagi kuantiti baki awal.']].forEach((r) => info.addRow(r));
  await sendWorkbook(res, wb, 'templat-import-stok.xlsx');
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

router.post('/import', requireRole('PENYELARAS'), upload.single('file'), async (req, res) => {
  if (!req.file) throw bad('Sila pilih fail Excel (.xlsx)');
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(req.file.buffer); } catch { throw bad('Fail tidak dapat dibaca. Pastikan format .xlsx'); }
  const ws = wb.worksheets[0];
  const headerRow = ws.getRow(1).values.map((v) => String(v || '').trim().toLowerCase());
  const colIndex = IMPORT_HEADERS.map((h) => headerRow.indexOf(h.toLowerCase()));
  if (colIndex[0] < 0 || colIndex[3] < 0) throw bad('Lajur "Nama Stok" dan "Kod Stok" tidak dijumpai. Gunakan templat import.');
  const cellVal = (row, idx) => {
    if (idx < 0) return null;
    let v = row.getCell(idx).value;
    if (v && typeof v === 'object') v = v.result ?? v.text ?? (v.richText ? v.richText.map((t) => t.text).join('') : null);
    return v === undefined || v === null || v === '' ? null : v;
  };
  const records = [];
  ws.eachRow((row, n) => {
    if (n === 1) return;
    const rec = {};
    IMPORT_KEYS.forEach((k, i) => { rec[k] = cellVal(row, colIndex[i]); });
    if (Object.values(rec).some((v) => v !== null)) records.push({ n, rec });
  });
  if (!records.length) throw bad('Tiada data dalam fail');
  if (records.length > 2000) throw bad('Maksimum 2000 baris setiap import');

  const errors = [];
  const created = await tx(async (c) => {
    let count = 0;
    for (const { n, rec } of records) {
      await c.query('SAVEPOINT row_sp');
      try {
        const catKey = String(rec.category || '').trim();
        if (!catKey) throw bad('Kategori wajib diisi');
        let cat = (await c.query('SELECT id FROM stock_categories WHERE deleted_at IS NULL AND (lower(code)=lower($1) OR lower(name)=lower($1))', [catKey])).rows[0];
        if (!cat) {
          cat = (await c.query('INSERT INTO stock_categories(code, name) VALUES ($1,$2) RETURNING id', [catKey.toUpperCase().slice(0, 30), catKey])).rows[0];
        }
        let locationId = null;
        if (rec.location) {
          const ln = String(rec.location).trim();
          let loc = (await c.query('SELECT id FROM stock_locations WHERE deleted_at IS NULL AND lower(name)=lower($1) LIMIT 1', [ln])).rows[0];
          if (!loc) loc = (await c.query('INSERT INTO stock_locations(name, warehouse) VALUES ($1,$2) RETURNING id', [ln, rec.warehouse ? String(rec.warehouse) : null])).rows[0];
          locationId = loc.id;
        }
        const body = { ...rec, category_id: cat.id, location_id: locationId };
        for (const k of ['description', 'card_no', 'stock_code', 'stock_group', 'unit', 'movement_type', 'warehouse', 'row_no', 'rack_no', 'level_no', 'bin_no', 'name']) {
          if (body[k] !== null && body[k] !== undefined) body[k] = String(body[k]);
        }
        await createItem(c, req, body);
        await c.query('RELEASE SAVEPOINT row_sp');
        count++;
      } catch (e) {
        await c.query('ROLLBACK TO SAVEPOINT row_sp');
        errors.push({ row: n, error: e.status ? e.message : 'Ralat tidak dijangka' });
        if (!e.status) console.error(e);
      }
    }
    // Import bersifat "semua atau tiada" supaya tiada data separuh
    if (errors.length) throw Object.assign(conflict(`Import dibatalkan: ${errors.length} baris mempunyai ralat`), { details: { errors } });
    await audit(c, req, { action: 'IMPORT_STOK', entity: 'stock_items', after: { count } });
    return count;
  });
  res.json({ ok: true, created });
});

router.get('/:id', async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const { rows: [item] } = await query(`${BASE} AND i.id=$1`, [id]);
  if (!item) throw notFound('Stok tidak dijumpai');
  item.level_status = levelStatus(item);
  if (!isStaff(req.user)) return res.json(Object.fromEntries([...PUBLIC_FIELDS, 'level_status'].map((k) => [k, item[k]])));
  res.json(item);
});

// Sejarah pergerakan stok
router.get('/:id/transactions', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const params = [id];
  // Baki berjalan dikira mengikut tarikh transaksi (bukan susunan rekod) supaya transaksi bertarikh lampau berada di tempat betul.
  // posted_balance_qty = baki semasa transaksi direkod (untuk rujukan audit).
  let sql = `SELECT t.*, t.balance_qty AS posted_balance_qty, t.balance_value AS posted_balance_value,
      SUM(t.direction*t.qty) OVER w AS run_qty, SUM(t.direction*t.total_value) OVER w AS run_value, u.full_name AS created_by_name
    FROM stock_transactions t LEFT JOIN users u ON u.id=t.created_by WHERE t.item_id=$1
    WINDOW w AS (ORDER BY t.txn_date, t.id)`;
  sql = `SELECT x.*, x.run_qty AS balance_qty, x.run_value AS balance_value FROM (${sql}) x WHERE 1=1`;
  if (req.query.year) { params.push(parseInt(req.query.year, 10)); sql += ` AND EXTRACT(YEAR FROM x.txn_date)=$${params.length}`; }
  sql += ' ORDER BY x.txn_date, x.id';
  res.json((await query(sql, params)).rows);
});

router.post('/', requireRole('PENYELARAS'), async (req, res) => {
  const item = await tx((c) => createItem(c, req, req.body));
  res.status(201).json(item);
});

router.put('/:id', requireRole('PENYELARAS'), async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const d = parseItem(req.body);
  const expectedVersion = int(req.body.version, 'Versi');
  await tx(async (c) => {
    const { rows: [before] } = await c.query('SELECT * FROM stock_items WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!before) throw notFound('Stok tidak dijumpai');
    if (expectedVersion && expectedVersion !== before.version) {
      throw conflict('Rekod stok ini telah dikemas kini oleh pengguna lain. Sila muat semula halaman.');
    }
    const dup = await c.query('SELECT 1 FROM stock_items WHERE lower(stock_code)=lower($1) AND id<>$2', [d.stock_code, id]);
    if (dup.rowCount) throw conflict(`No. kod stok "${d.stock_code}" telah digunakan`);
    if (!d.card_no) d.card_no = before.card_no;
    const { rows: [after] } = await c.query(
      `UPDATE stock_items SET ${COLS.map((k, i) => `${k}=$${i + 2}`).join(', ')}, version=version+1, updated_at=now()
       WHERE id=$1 RETURNING *`, [id, ...COLS.map((k) => d[k])]);
    await audit(c, req, { action: 'KEMASKINI_STOK', entity: 'stock_items', entityId: id, refNo: before.reg_no, before, after });
  });
  res.json({ ok: true });
});

// Nyahaktif / aktifkan (tiada padam terus)
router.post('/:id/status', requireRole('PENYELARAS'), async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const status = req.body.status === 'TIDAK_AKTIF' ? 'TIDAK_AKTIF' : 'AKTIF';
  const reason = str(req.body.reason, 'Sebab', { max: 500 });
  await tx(async (c) => {
    const { rows: [before] } = await c.query('SELECT * FROM stock_items WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!before) throw notFound('Stok tidak dijumpai');
    await c.query('UPDATE stock_items SET status=$2, version=version+1, updated_at=now() WHERE id=$1', [id, status]);
    await audit(c, req, { action: status === 'AKTIF' ? 'AKTIFKAN_STOK' : 'NYAHAKTIF_STOK', entity: 'stock_items', entityId: id,
      refNo: before.reg_no, before: { status: before.status }, after: { status, reason } });
  });
  res.json({ ok: true });
});

module.exports = router;

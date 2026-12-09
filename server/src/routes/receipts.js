const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const { query, tx } = require('../db');
const config = require('../config');
const { requireRole } = require('../middleware/auth');
const { str, num, int, date, today, round } = require('../validate');
const { bad, notFound, conflict } = require('../errors');
const { audit } = require('../services/audit');
const { nextNumber } = require('../services/numbering');
const { lockItems, postIn, postOut, getSettings } = require('../services/stock');
const { notifyRoles } = require('../services/notify');

const router = express.Router();
router.use(requireRole('ADMIN', 'PENYELARAS'));
const writer = requireRole('PENYELARAS');

const ALLOWED_MIME = ['application/pdf', 'image/png', 'image/jpeg',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => { const d = path.join(config.uploadDir, 'lampiran'); fs.mkdirSync(d, { recursive: true }); cb(null, d); },
    filename: (_req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${path.extname(file.originalname).toLowerCase().slice(0, 8)}`),
  }),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024, files: 5 },
  fileFilter: (_req, file, cb) => cb(null, ALLOWED_MIME.includes(file.mimetype)),
});

const SELECT = `SELECT r.*, s.name AS supplier_name, u.full_name AS store_officer_name, cb.full_name AS created_by_name
  FROM stock_receipts r LEFT JOIN suppliers s ON s.id=r.supplier_id LEFT JOIN users u ON u.id=r.store_officer_id
  LEFT JOIN users cb ON cb.id=r.created_by`;

router.get('/', async (req, res) => {
  const params = [];
  let sql = `${SELECT} WHERE 1=1`;
  if (req.query.from) { params.push(req.query.from); sql += ` AND r.receipt_date >= $${params.length}`; }
  if (req.query.to) { params.push(req.query.to); sql += ` AND r.receipt_date <= $${params.length}`; }
  if (req.query.status) { params.push(req.query.status); sql += ` AND r.status=$${params.length}`; }
  if (req.query.q) {
    params.push(`%${req.query.q}%`);
    sql += ` AND (r.receipt_no ILIKE $${params.length} OR s.name ILIKE $${params.length} OR r.order_no ILIKE $${params.length}
      OR EXISTS (SELECT 1 FROM stock_receipt_items ri JOIN stock_items i ON i.id=ri.item_id WHERE ri.receipt_id=r.id AND i.name ILIKE $${params.length}))`;
  }
  sql += ' ORDER BY r.receipt_date DESC, r.id DESC LIMIT 500';
  res.json((await query(sql, params)).rows);
});

async function loadReceipt(id) {
  const { rows: [r] } = await query(`${SELECT} WHERE r.id=$1`, [id]);
  if (!r) throw notFound('Rekod penerimaan tidak dijumpai');
  r.items = (await query(`SELECT ri.*, i.name, i.stock_code, i.unit, i.reg_no FROM stock_receipt_items ri JOIN stock_items i ON i.id=ri.item_id
    WHERE ri.receipt_id=$1 ORDER BY ri.id`, [id])).rows;
  r.attachments = (await query(`SELECT id, file_name, mime_type, size_bytes, created_at FROM stock_documents
    WHERE ref_type='TERIMAAN' AND ref_id=$1 AND doc_type='LAMPIRAN' ORDER BY id`, [id])).rows;
  return r;
}

router.get('/:id', async (req, res) => {
  res.json(await loadReceipt(int(req.params.id, 'ID', { required: true })));
});

/**
 * Rekod & sahkan penerimaan. Body (multipart atau JSON):
 *  receipt_date, order_no, order_date, delivery_no, receipt_type, transport_info, supplier_id, store_officer_id, notes,
 *  items: [{ item_id, qty, unit_price, notes }], idempotency_key
 */
router.post('/', writer, upload.array('attachments', 5), async (req, res) => {
  const b = req.body;
  let items = b.items;
  if (typeof items === 'string') { try { items = JSON.parse(items); } catch { throw bad('Senarai item tidak sah'); } }
  if (!Array.isArray(items) || !items.length) throw bad('Sila masukkan sekurang-kurangnya satu stok');
  if (items.length > 100) throw bad('Maksimum 100 baris setiap penerimaan');
  const h = {
    receipt_date: date(b.receipt_date, 'Tarikh penerimaan', { required: true, notFuture: true }),
    order_no: str(b.order_no, 'No. nota pesanan', { max: 80 }),
    order_date: date(b.order_date, 'Tarikh nota pesanan'),
    delivery_no: str(b.delivery_no, 'No. nota hantaran', { max: 80 }),
    receipt_type: str(b.receipt_type, 'Jenis penerimaan', { max: 60 }),
    transport_info: str(b.transport_info, 'Maklumat pengangkutan', { max: 1000 }),
    supplier_id: int(b.supplier_id, 'Pembekal'),
    store_officer_id: int(b.store_officer_id, 'Pegawai stor') || req.user.id,
    notes: str(b.notes, 'Catatan', { max: 2000 }),
    idempotency_key: str(b.idempotency_key, 'Kunci', { max: 80 }),
  };
  const lines = items.map((it, i) => ({
    item_id: int(it.item_id, `Stok baris ${i + 1}`, { required: true }),
    qty: num(it.qty, `Kuantiti diterima baris ${i + 1}`, { required: true, positive: true }),
    unit_price: num(it.unit_price, `Harga seunit baris ${i + 1}`, { required: true, min: 0 }),
    notes: str(it.notes, 'Catatan', { max: 500 }),
  }));
  const ids = lines.map((l) => l.item_id);
  if (new Set(ids).size !== ids.length) throw bad('Stok yang sama tidak boleh diulang dalam satu penerimaan. Gabungkan kuantiti.');

  // Elak transaksi berganda (klik dua kali / hantar semula)
  if (h.idempotency_key) {
    const ex = await query('SELECT id, receipt_no FROM stock_receipts WHERE idempotency_key=$1', [h.idempotency_key]);
    if (ex.rowCount) return res.status(200).json({ ...ex.rows[0], duplicate: true });
  }

  const result = await tx(async (c) => {
    const locked = await lockItems(c, ids);
    for (const l of lines) {
      if (locked.get(l.item_id).status !== 'AKTIF') throw conflict(`Stok "${locked.get(l.item_id).name}" tidak aktif`);
    }
    const supplier = h.supplier_id ? (await c.query('SELECT name FROM suppliers WHERE id=$1', [h.supplier_id])).rows[0] : null;
    if (h.supplier_id && !supplier) throw bad('Pembekal tidak sah');
    const receiptNo = await nextNumber(c, 'TR', parseInt(h.receipt_date.slice(0, 4), 10));
    const total = round(lines.reduce((s, l) => s + l.qty * l.unit_price, 0));
    let receipt;
    try {
      ({ rows: [receipt] } = await c.query(
        `INSERT INTO stock_receipts(receipt_no, receipt_date, order_no, order_date, delivery_no, receipt_type, transport_info, supplier_id,
          store_officer_id, notes, status, total_value, idempotency_key, created_by, confirmed_at, confirmed_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'DISAHKAN',$11,$12,$13,now(),$13) RETURNING *`,
        [receiptNo, h.receipt_date, h.order_no, h.order_date, h.delivery_no, h.receipt_type, h.transport_info, h.supplier_id,
          h.store_officer_id, h.notes, total, h.idempotency_key, req.user.id]));
    } catch (e) {
      if (e.code === '23505' && String(e.constraint).includes('idempotency')) throw conflict('Penerimaan ini telah direkodkan (transaksi berganda dihalang)');
      throw e;
    }
    for (const l of lines) {
      const lineTotal = round(l.qty * l.unit_price);
      await c.query(`INSERT INTO stock_receipt_items(receipt_id, item_id, qty, unit_price, total_price, notes) VALUES ($1,$2,$3,$4,$5,$6)`,
        [receipt.id, l.item_id, l.qty, l.unit_price, lineTotal, l.notes]);
      await postIn(c, locked.get(l.item_id), {
        qty: l.qty, unitCost: l.unit_price, totalValue: lineTotal, date: h.receipt_date, txnType: 'TERIMAAN', refType: 'TERIMAAN',
        refId: receipt.id, refNo: receiptNo, party: supplier ? supplier.name : h.receipt_type, notes: l.notes, userId: req.user.id,
      });
    }
    for (const f of req.files || []) {
      await c.query(`INSERT INTO stock_documents(doc_type, ref_type, ref_id, ref_no, file_name, stored_name, mime_type, size_bytes, generated_by)
        VALUES ('LAMPIRAN','TERIMAAN',$1,$2,$3,$4,$5,$6,$7)`, [receipt.id, receiptNo, f.originalname.slice(0, 250), f.filename, f.mimetype, f.size, req.user.id]);
    }
    await notifyRoles(c, ['PENYELARAS', 'ADMIN'], {
      type: 'PENERIMAAN_BAHARU', title: `Penerimaan stok ${receiptNo}`,
      message: `${lines.length} jenis stok diterima bernilai RM ${total.toFixed(2)}.`, link: `/penerimaan/${receipt.id}`,
    });
    await audit(c, req, { action: 'SAHKAN_PENERIMAAN', entity: 'stock_receipts', entityId: receipt.id, refNo: receiptNo, after: { ...receipt, items: lines } });
    return { id: receipt.id, receipt_no: receiptNo };
  }).catch((e) => {
    for (const f of req.files || []) fs.unlink(f.path, () => {});
    throw e;
  });
  res.status(201).json(result);
});

/** Pembatalan penerimaan melalui transaksi pelarasan (rekod asal kekal). */
router.post('/:id/cancel', writer, async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const reason = str(req.body.reason, 'Sebab pembatalan', { required: true, max: 1000 });
  const result = await tx(async (c) => {
    const { rows: [r] } = await c.query('SELECT * FROM stock_receipts WHERE id=$1 FOR UPDATE', [id]);
    if (!r) throw notFound('Rekod penerimaan tidak dijumpai');
    if (r.status === 'DIBATALKAN') throw conflict('Penerimaan ini telah dibatalkan');
    const { rows: lines } = await c.query('SELECT * FROM stock_receipt_items WHERE receipt_id=$1 ORDER BY id', [id]);
    const locked = await lockItems(c, lines.map((l) => l.item_id));
    const settings = await getSettings(c);
    const d = today();
    const adjNo = await nextNumber(c, 'PL', parseInt(d.slice(0, 4), 10));
    for (const l of lines) {
      const item = locked.get(l.item_id);
      if (item.current_qty < l.qty) {
        throw conflict(`Pembatalan tidak dapat dibuat: baki "${item.name}" (${item.current_qty}) kurang daripada kuantiti diterima (${l.qty}) kerana stok telah dikeluarkan. Gunakan pelarasan stok.`);
      }
      await postOut(c, item, {
        qty: l.qty, fixedUnitCost: l.unit_price, date: d, txnType: 'BATAL_TERIMAAN', refType: 'PELARASAN', refId: r.id,
        refNo: adjNo, notes: `Pembatalan ${r.receipt_no}: ${reason}`, userId: req.user.id,
        preferLot: { sourceType: 'TERIMAAN', sourceId: r.id },
      }, settings);
    }
    await c.query(`INSERT INTO stock_adjustments(adjustment_no, adjustment_date, adj_type, ref_type, ref_id, reason, created_by)
      VALUES ($1,$2,'PEMBATALAN_TERIMAAN','TERIMAAN',$3,$4,$5)`, [adjNo, d, r.id, reason, req.user.id]);
    await c.query(`UPDATE stock_receipts SET status='DIBATALKAN', cancelled_at=now(), cancelled_by=$2, cancel_reason=$3 WHERE id=$1`, [id, req.user.id, reason]);
    await audit(c, req, { action: 'BATAL_PENERIMAAN', entity: 'stock_receipts', entityId: id, refNo: r.receipt_no,
      before: { status: r.status }, after: { status: 'DIBATALKAN', reason, adjustment_no: adjNo } });
    return { adjustment_no: adjNo };
  });
  res.json({ ok: true, ...result });
});

router.get('/:id/attachments/:docId', async (req, res) => {
  const { rows: [d] } = await query(`SELECT * FROM stock_documents WHERE id=$1 AND ref_type='TERIMAAN' AND ref_id=$2 AND doc_type='LAMPIRAN'`,
    [int(req.params.docId, 'ID', { required: true }), int(req.params.id, 'ID', { required: true })]);
  if (!d) throw notFound('Lampiran tidak dijumpai');
  const p = path.join(config.uploadDir, 'lampiran', path.basename(d.stored_name));
  if (!fs.existsSync(p)) throw notFound('Fail lampiran tiada dalam storan');
  res.download(p, d.file_name);
});

module.exports = router;

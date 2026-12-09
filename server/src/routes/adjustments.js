const express = require('express');
const { query, tx } = require('../db');
const { requireRole } = require('../middleware/auth');
const { str, num, int, date, today } = require('../validate');
const { bad } = require('../errors');
const { audit } = require('../services/audit');
const { nextNumber } = require('../services/numbering');
const { lockItem, postIn, postOut } = require('../services/stock');

const router = express.Router();
router.use(requireRole('ADMIN', 'PENYELARAS'));

router.get('/', async (req, res) => {
  const params = [];
  let sql = `SELECT a.*, i.name AS item_name, i.stock_code, i.unit, u.full_name AS created_by_name,
    COALESCE(r.receipt_no, s.issue_no) AS ref_doc_no
    FROM stock_adjustments a LEFT JOIN stock_items i ON i.id=a.item_id LEFT JOIN users u ON u.id=a.created_by
    LEFT JOIN stock_receipts r ON a.ref_type='TERIMAAN' AND r.id=a.ref_id
    LEFT JOIN stock_issues s ON a.ref_type='KELUARAN' AND s.id=a.ref_id WHERE 1=1`;
  if (req.query.from) { params.push(req.query.from); sql += ` AND a.adjustment_date >= $${params.length}`; }
  if (req.query.to) { params.push(req.query.to); sql += ` AND a.adjustment_date <= $${params.length}`; }
  sql += ' ORDER BY a.id DESC LIMIT 500';
  res.json((await query(sql, params)).rows);
});

/** Pelarasan manual (cth. hasil verifikasi stor, kerosakan, pulangan). body: { item_id, adj_type: TAMBAH|KURANG, qty, unit_cost, adjustment_date, reason } */
router.post('/', requireRole('PENYELARAS'), async (req, res) => {
  const b = req.body;
  const itemId = int(b.item_id, 'Stok', { required: true });
  const type = b.adj_type;
  if (!['TAMBAH', 'KURANG'].includes(type)) throw bad('Jenis pelarasan tidak sah');
  const qty = num(b.qty, 'Kuantiti', { required: true, positive: true });
  const unitCost = num(b.unit_cost, 'Harga seunit', { required: type === 'TAMBAH', min: 0 });
  const d = date(b.adjustment_date, 'Tarikh pelarasan', { notFuture: true }) || today();
  const reason = str(b.reason, 'Sebab pelarasan', { required: true, max: 1000 });
  const key = str(b.idempotency_key, 'Kunci', { max: 80 });
  if (key) {
    const ex = await query('SELECT id, adjustment_no FROM stock_adjustments WHERE idempotency_key=$1', [key]);
    if (ex.rowCount) return res.json({ ...ex.rows[0], duplicate: true });
  }
  const result = await tx(async (c) => {
    const item = await lockItem(c, itemId);
    const no = await nextNumber(c, 'PL', parseInt(d.slice(0, 4), 10));
    const { rows: [adj] } = await c.query(
      `INSERT INTO stock_adjustments(adjustment_no, adjustment_date, adj_type, item_id, qty, unit_cost, reason, idempotency_key, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`, [no, d, type, itemId, qty, unitCost, reason, key, req.user.id]);
    const common = { qty, date: d, refType: 'PELARASAN', refId: adj.id, refNo: no, notes: reason, userId: req.user.id };
    const txn = type === 'TAMBAH'
      ? await postIn(c, item, { ...common, unitCost, txnType: 'PELARASAN_TAMBAH', lotSource: 'PELARASAN' })
      : await postOut(c, item, { ...common, txnType: 'PELARASAN_KURANG' });
    if (type === 'KURANG') await c.query('UPDATE stock_adjustments SET unit_cost=$2 WHERE id=$1', [adj.id, txn.unit_cost]);
    await audit(c, req, { action: 'PELARASAN_STOK', entity: 'stock_adjustments', entityId: adj.id, refNo: no,
      before: { qty: txn.balance_qty - txn.direction * qty }, after: { ...adj, balance_qty: txn.balance_qty, balance_value: txn.balance_value } });
    return { id: adj.id, adjustment_no: no };
  });
  res.status(201).json(result);
});

module.exports = router;

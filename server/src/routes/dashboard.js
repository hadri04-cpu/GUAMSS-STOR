const express = require('express');
const { query } = require('../db');
const { requireAuth, isStaff } = require('../middleware/auth');
const { today } = require('../validate');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const year = parseInt(req.query.year || today().slice(0, 4), 10);
  const monthStart = today().slice(0, 8) + '01';

  if (!isStaff(req.user)) {
    // Dashboard ringkas untuk Guru/AKP
    const { rows: [s] } = await query(`SELECT
        count(*) FILTER (WHERE status NOT IN ('DRAF','SELESAI','DITOLAK','DIBATALKAN'))::int AS active,
        count(*) FILTER (WHERE status='DIKELUARKAN')::int AS to_confirm,
        count(*) FILTER (WHERE status='SELESAI')::int AS done,
        count(*) FILTER (WHERE status='DRAF')::int AS drafts
      FROM stock_requests WHERE requester_id=$1`, [req.user.id]);
    const { rows: recent } = await query(`SELECT id, request_no, request_date, status, purpose FROM stock_requests WHERE requester_id=$1
      ORDER BY created_at DESC LIMIT 8`, [req.user.id]);
    return res.json({ role: 'PENGGUNA', stats: s, recent_requests: recent });
  }

  const { rows: [stats] } = await query(`SELECT
      count(*) FILTER (WHERE status='AKTIF')::int AS item_types,
      COALESCE(SUM(current_qty),0) AS total_qty,
      COALESCE(SUM(current_value),0) AS total_value,
      count(*) FILTER (WHERE status='AKTIF' AND min_level > 0 AND current_qty > 0 AND current_qty <= min_level)::int AS below_min,
      count(*) FILTER (WHERE status='AKTIF' AND current_qty <= 0)::int AS out_of_stock
    FROM stock_items WHERE deleted_at IS NULL`);
  const { rows: [m] } = await query(`SELECT
      COALESCE((SELECT SUM(total_value) FROM stock_receipts WHERE status='DISAHKAN' AND receipt_date >= $1),0) AS receipts_value,
      (SELECT count(*) FROM stock_receipts WHERE status='DISAHKAN' AND receipt_date >= $1)::int AS receipts_count,
      COALESCE((SELECT SUM(total_value) FROM stock_issues WHERE status='DISAHKAN' AND issue_date >= $1),0) AS issues_value,
      (SELECT count(*) FROM stock_issues WHERE status='DISAHKAN' AND issue_date >= $1)::int AS issues_count,
      (SELECT count(*) FROM stock_requests WHERE status IN ('DIHANTAR','DALAM_SEMAKAN'))::int AS pending_requests,
      (SELECT count(*) FROM stock_requests WHERE status IN ('DILULUSKAN','DILULUSKAN_SEBAHAGIAN','MENUNGGU_PENGELUARAN'))::int AS awaiting_issue`, [monthStart]);

  // Graf bulanan (nilai bersih) bagi tahun dipilih
  const { rows: monthly } = await query(`SELECT EXTRACT(MONTH FROM txn_date)::int AS month,
      COALESCE(SUM(CASE WHEN txn_type='TERIMAAN' THEN total_value WHEN txn_type='BATAL_TERIMAAN' THEN -total_value END),0) AS receipts,
      COALESCE(SUM(CASE WHEN txn_type='KELUARAN' THEN total_value WHEN txn_type='BATAL_KELUARAN' THEN -total_value END),0) AS issues,
      COALESCE(SUM(CASE WHEN txn_type='TERIMAAN' THEN qty WHEN txn_type='BATAL_TERIMAAN' THEN -qty END),0) AS receipts_qty,
      COALESCE(SUM(CASE WHEN txn_type='KELUARAN' THEN qty WHEN txn_type='BATAL_KELUARAN' THEN -qty END),0) AS issues_qty
    FROM stock_transactions WHERE EXTRACT(YEAR FROM txn_date)=$1 GROUP BY 1 ORDER BY 1`, [year]);
  const months = Array.from({ length: 12 }, (_, i) => {
    const r = monthly.find((x) => x.month === i + 1) || {};
    return { month: i + 1, receipts: r.receipts || 0, issues: r.issues || 0, receipts_qty: r.receipts_qty || 0, issues_qty: r.issues_qty || 0 };
  });

  const { rows: byCategory } = await query(`SELECT c.name AS category, COALESCE(SUM(i.current_value),0) AS value, count(i.id)::int AS items
    FROM stock_categories c LEFT JOIN stock_items i ON i.category_id=c.id AND i.deleted_at IS NULL
    WHERE c.deleted_at IS NULL GROUP BY c.name HAVING count(i.id) > 0 ORDER BY value DESC`);

  // Pergerakan tahunan (5 tahun)
  const { rows: yearly } = await query(`SELECT EXTRACT(YEAR FROM txn_date)::int AS year,
      COALESCE(SUM(CASE WHEN txn_type IN ('TERIMAAN') THEN total_value WHEN txn_type='BATAL_TERIMAAN' THEN -total_value END),0) AS receipts,
      COALESCE(SUM(CASE WHEN txn_type IN ('KELUARAN') THEN total_value WHEN txn_type='BATAL_KELUARAN' THEN -total_value END),0) AS issues,
      COUNT(*)::int AS transactions
    FROM stock_transactions WHERE txn_date >= make_date($1 - 4, 1, 1) GROUP BY 1 ORDER BY 1`, [year]);

  const { rows: recentTxns } = await query(`SELECT t.id, t.txn_date, t.txn_type, t.qty, t.direction, t.total_value, t.ref_no, t.ref_type, t.ref_id,
      i.name, i.unit FROM stock_transactions t JOIN stock_items i ON i.id=t.item_id ORDER BY t.id DESC LIMIT 8`);
  const { rows: recentRequests } = await query(`SELECT id, request_no, requester_name, department_name, request_date, status
    FROM stock_requests WHERE status <> 'DRAF' ORDER BY submitted_at DESC NULLS LAST LIMIT 8`);
  const { rows: alerts } = await query(`SELECT id, name, stock_code, unit, current_qty, min_level FROM stock_items
    WHERE deleted_at IS NULL AND status='AKTIF' AND (current_qty <= 0 OR (min_level > 0 AND current_qty <= min_level))
    ORDER BY current_qty, name LIMIT 10`);

  res.json({ role: req.user.role, year, stats: { ...stats, ...m }, months, byCategory, yearly, recentTxns, recentRequests, alerts });
});

module.exports = router;

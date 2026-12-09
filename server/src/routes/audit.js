const express = require('express');
const { query } = require('../db');
const { requireRole } = require('../middleware/auth');

const router = express.Router();
router.use(requireRole('ADMIN'));

router.get('/', async (req, res) => {
  const params = [];
  let sql = 'SELECT * FROM audit_logs WHERE 1=1';
  if (req.query.from) { params.push(req.query.from); sql += ` AND created_at >= $${params.length}::date`; }
  if (req.query.to) { params.push(req.query.to); sql += ` AND created_at < ($${params.length}::date + 1)`; }
  if (req.query.action) { params.push(`%${req.query.action}%`); sql += ` AND action ILIKE $${params.length}`; }
  if (req.query.user) { params.push(`%${req.query.user}%`); sql += ` AND username ILIKE $${params.length}`; }
  if (req.query.entity) { params.push(req.query.entity); sql += ` AND entity=$${params.length}`; }
  if (req.query.ref) { params.push(`%${req.query.ref}%`); sql += ` AND (ref_no ILIKE $${params.length} OR entity_id ILIKE $${params.length})`; }
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  sql += ` ORDER BY id DESC LIMIT 100 OFFSET ${(page - 1) * 100}`;
  res.json((await query(sql, params)).rows);
});

module.exports = router;

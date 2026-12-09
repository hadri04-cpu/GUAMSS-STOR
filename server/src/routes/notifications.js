const express = require('express');
const { query } = require('../db');
const { requireAuth } = require('../middleware/auth');
const { int } = require('../validate');

const router = express.Router();
router.use(requireAuth);

router.get('/', async (req, res) => {
  const { rows } = await query(`SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT ${req.query.limit === 'all' ? 300 : 30}`, [req.user.id]);
  const { rows: [c] } = await query('SELECT count(*)::int AS unread FROM notifications WHERE user_id=$1 AND NOT is_read', [req.user.id]);
  res.json({ items: rows, unread: c.unread });
});

router.post('/:id/read', async (req, res) => {
  await query('UPDATE notifications SET is_read=TRUE WHERE id=$1 AND user_id=$2', [int(req.params.id, 'ID', { required: true }), req.user.id]);
  res.json({ ok: true });
});

router.post('/read-all', async (req, res) => {
  await query('UPDATE notifications SET is_read=TRUE WHERE user_id=$1 AND NOT is_read', [req.user.id]);
  res.json({ ok: true });
});

module.exports = router;

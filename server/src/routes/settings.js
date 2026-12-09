const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { query, tx } = require('../db');
const config = require('../config');
const { requireRole, requireAuth } = require('../middleware/auth');
const { str, num, int, oneOf } = require('../validate');
const { bad } = require('../errors');
const { audit } = require('../services/audit');
const { VALUATION_METHODS } = require('../services/stock');

const router = express.Router();

const FIELDS = ['ministry_name', 'department_name', 'school_address', 'store_category', 'store_officer_name', 'store_officer_position',
  'technical_officer_name', 'technical_officer_position', 'approver_name', 'approver_position', 'receiver_name', 'receiver_position'];

router.get('/', requireAuth, async (_req, res) => {
  const { rows } = await query('SELECT * FROM store_settings WHERE id=1');
  res.json(rows[0]);
});

router.put('/', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const b = req.body;
  const vals = FIELDS.map((f) => str(b[f], f, { max: 300 }));
  const usageYear = int(b.usage_year, 'Tahun penggunaan', { min: 2000, max: 2100 });
  const prevBal = num(b.previous_year_balance, 'Baki tahun sebelumnya', { min: 0 });
  const method = oneOf(b.valuation_method, 'Kaedah penilaian', VALUATION_METHODS, { required: true });
  const allowPartial = b.allow_partial_issue !== false;
  const sessionHours = int(b.session_hours ?? 8, 'Tempoh sesi (jam)', { min: 1, max: 24 });
  // Kaedah penilaian & tempoh sesi hanya oleh Admin
  await tx(async (c) => {
    const { rows: [before] } = await c.query('SELECT * FROM store_settings WHERE id=1 FOR UPDATE');
    const isAdmin = req.user.role === 'ADMIN';
    const sets = FIELDS.map((f, i) => `${f}=$${i + 1}`).join(', ');
    const params = [...vals, usageYear, prevBal,
      isAdmin ? method : before.valuation_method, isAdmin ? allowPartial : before.allow_partial_issue,
      isAdmin ? sessionHours : before.session_hours, req.user.id];
    const n = FIELDS.length;
    const { rows: [after] } = await c.query(
      `UPDATE store_settings SET ${sets}, usage_year=$${n + 1}, previous_year_balance=$${n + 2}, valuation_method=$${n + 3},
       allow_partial_issue=$${n + 4}, session_hours=$${n + 5}, updated_by=$${n + 6}, updated_at=now() WHERE id=1 RETURNING *`, params);
    await audit(c, req, { action: 'KEMASKINI_TETAPAN_STOR', entity: 'store_settings', entityId: 1, before, after });
  });
  res.json({ ok: true });
});

const logoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => { fs.mkdirSync(config.uploadDir, { recursive: true }); cb(null, config.uploadDir); },
    filename: (_req, file, cb) => cb(null, `logo-${Date.now()}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, ['image/png', 'image/jpeg'].includes(file.mimetype)),
});

router.post('/logo', requireRole('ADMIN'), logoUpload.single('logo'), async (req, res) => {
  if (!req.file) throw bad('Sila muat naik fail logo PNG atau JPG (maks 2MB)');
  await query('UPDATE store_settings SET logo_path=$1, updated_at=now() WHERE id=1', [req.file.filename]);
  await audit(null, req, { action: 'KEMASKINI_LOGO', entity: 'store_settings', entityId: 1, after: { logo_path: req.file.filename } });
  res.json({ ok: true });
});

// Logo awam (dipaparkan di halaman log masuk)
router.get('/logo', async (_req, res) => {
  const { rows } = await query('SELECT logo_path FROM store_settings WHERE id=1');
  const p = rows[0] && rows[0].logo_path && path.join(config.uploadDir, path.basename(rows[0].logo_path));
  if (!p || !fs.existsSync(p)) return res.status(404).end();
  res.sendFile(p);
});

router.get('/public', async (_req, res) => {
  const { rows } = await query('SELECT ministry_name, department_name, (logo_path IS NOT NULL) AS has_logo FROM store_settings WHERE id=1');
  res.json(rows[0] || {});
});

module.exports = router;

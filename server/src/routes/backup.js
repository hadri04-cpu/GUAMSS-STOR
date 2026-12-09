const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { query } = require('../db');
const config = require('../config');
const { requireRole } = require('../middleware/auth');
const { str, int } = require('../validate');
const { bad, notFound } = require('../errors');
const { audit } = require('../services/audit');
const { createBackup, restoreBackup } = require('../services/backup');

const router = express.Router();
router.use(requireRole('ADMIN'));

router.get('/', async (_req, res) => {
  const { rows } = await query(`SELECT b.*, u.full_name AS created_by_name FROM backups b LEFT JOIN users u ON u.id=b.created_by ORDER BY b.id DESC`);
  res.json(rows.map((r) => ({ ...r, exists: fs.existsSync(path.join(config.backupDir, path.basename(r.file_name))) })));
});

router.post('/', async (req, res) => {
  const b = await createBackup(req.user.id, str(req.body.notes, 'Catatan', { max: 300 }));
  await audit(null, req, { action: 'SANDARAN_DATA', entity: 'backups', entityId: b.id, refNo: b.file_name });
  res.status(201).json(b);
});

router.get('/:id/download', async (req, res) => {
  const { rows: [b] } = await query('SELECT * FROM backups WHERE id=$1', [int(req.params.id, 'ID', { required: true })]);
  if (!b) throw notFound();
  const p = path.join(config.backupDir, path.basename(b.file_name));
  if (!fs.existsSync(p)) throw notFound('Fail sandaran tiada dalam storan');
  await audit(null, req, { action: 'MUAT_TURUN_SANDARAN', entity: 'backups', entityId: b.id, refNo: b.file_name });
  res.download(p, b.file_name);
});

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } });

/** Pulihkan daripada fail dimuat naik atau sandaran sedia ada (body.backup_id). Sandaran keselamatan dibuat dahulu. */
router.post('/restore', upload.single('file'), async (req, res) => {
  if (req.body.confirm !== 'PULIHKAN') throw bad('Taip "PULIHKAN" untuk mengesahkan pemulihan data');
  let buffer;
  let source;
  if (req.file) { buffer = req.file.buffer; source = req.file.originalname; } else {
    const { rows: [b] } = await query('SELECT * FROM backups WHERE id=$1', [int(req.body.backup_id, 'Sandaran', { required: true })]);
    if (!b) throw notFound('Sandaran tidak dijumpai');
    const p = path.join(config.backupDir, path.basename(b.file_name));
    if (!fs.existsSync(p)) throw notFound('Fail sandaran tiada dalam storan');
    buffer = fs.readFileSync(p);
    source = b.file_name;
  }
  const safety = await createBackup(req.user.id, `Automatik sebelum pemulihan daripada ${source}`);
  let result;
  try { result = await restoreBackup(buffer); } catch (e) { throw bad(e.message || 'Pemulihan gagal'); }
  // rekod sandaran keselamatan & audit dalam pangkalan data yang dipulihkan
  await query('INSERT INTO backups(file_name, size_bytes, notes) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [safety.file_name, safety.size_bytes, safety.notes]);
  await audit(null, { ip: req.ip, user: null }, { action: 'PULIH_DATA', entity: 'backups', refNo: source,
    after: { restored_by: req.user.username, safety_backup: safety.file_name, ...result } });
  res.clearCookie('estor_sid', { path: '/' });
  res.json({ ok: true, safety_backup: safety.file_name, ...result });
});

module.exports = router;

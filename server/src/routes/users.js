const express = require('express');
const bcrypt = require('bcryptjs');
const { query, tx } = require('../db');
const { requireRole } = require('../middleware/auth');
const { str, int, oneOf } = require('../validate');
const { bad, notFound, conflict } = require('../errors');
const { audit } = require('../services/audit');
const { validatePassword } = require('../services/password');

const router = express.Router();
router.use(requireRole('ADMIN'));

const SELECT = `SELECT u.id, u.username, u.full_name, u.position, u.staff_category, u.email, u.phone, u.role_id, r.code AS role,
  r.name AS role_name, u.department_id, d.name AS department_name, u.is_active, u.must_change_password, u.last_login_at, u.created_at
  FROM users u JOIN roles r ON r.id=u.role_id LEFT JOIN departments d ON d.id=u.department_id WHERE u.deleted_at IS NULL`;

router.get('/', async (req, res) => {
  const params = [];
  let sql = SELECT;
  if (req.query.q) { params.push(`%${req.query.q}%`); sql += ` AND (u.full_name ILIKE $${params.length} OR u.username ILIKE $${params.length})`; }
  if (req.query.role) { params.push(req.query.role); sql += ` AND r.code=$${params.length}`; }
  sql += ' ORDER BY u.full_name';
  res.json((await query(sql, params)).rows);
});

router.get('/roles', async (_req, res) => {
  res.json((await query('SELECT * FROM roles ORDER BY id')).rows);
});

function parse(body, isNew) {
  return {
    username: isNew ? str(body.username, 'ID pengguna', { required: true, max: 60 }).toLowerCase() : undefined,
    full_name: str(body.full_name, 'Nama penuh', { required: true, max: 150 }),
    position: str(body.position, 'Jawatan', { max: 150 }),
    staff_category: oneOf(body.staff_category || null, 'Kategori staf', ['GURU', 'AKP', 'LAIN']),
    email: str(body.email, 'E-mel', { max: 150 }),
    phone: str(body.phone, 'No. telefon', { max: 30 }),
    role_id: int(body.role_id, 'Peranan', { required: true }),
    department_id: int(body.department_id, 'Jabatan/Unit'),
  };
}

router.post('/', async (req, res) => {
  const d = parse(req.body, true);
  if (!/^[a-z0-9._-]{3,60}$/.test(d.username)) throw bad('ID pengguna hanya boleh mengandungi huruf kecil, nombor, titik, sengkang (min 3 aksara)');
  const pw = validatePassword(req.body.password);
  const exists = await query('SELECT 1 FROM users WHERE lower(username)=$1', [d.username]);
  if (exists.rowCount) throw conflict('ID pengguna telah wujud');
  const hash = await bcrypt.hash(pw, 12);
  const user = await tx(async (c) => {
    const { rows } = await c.query(
      `INSERT INTO users(username, password_hash, full_name, position, staff_category, email, phone, role_id, department_id, must_change_password)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,TRUE) RETURNING *`,
      [d.username, hash, d.full_name, d.position, d.staff_category, d.email, d.phone, d.role_id, d.department_id]);
    await audit(c, req, { action: 'TAMBAH_PENGGUNA', entity: 'users', entityId: rows[0].id, after: rows[0] });
    return rows[0];
  });
  res.status(201).json({ id: user.id });
});

router.put('/:id', async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const d = parse(req.body, false);
  await tx(async (c) => {
    const { rows: [before] } = await c.query('SELECT * FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!before) throw notFound('Pengguna tidak dijumpai');
    if (before.id === req.user.id && before.role_id !== d.role_id) throw bad('Anda tidak boleh menukar peranan akaun sendiri');
    const { rows: [after] } = await c.query(
      `UPDATE users SET full_name=$2, position=$3, staff_category=$4, email=$5, phone=$6, role_id=$7, department_id=$8, updated_at=now()
       WHERE id=$1 RETURNING *`,
      [id, d.full_name, d.position, d.staff_category, d.email, d.phone, d.role_id, d.department_id]);
    if (before.role_id !== d.role_id) await c.query('DELETE FROM sessions WHERE user_id=$1', [id]);
    await audit(c, req, { action: 'KEMASKINI_PENGGUNA', entity: 'users', entityId: id, before, after });
  });
  res.json({ ok: true });
});

router.post('/:id/status', async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const active = !!req.body.is_active;
  if (id === req.user.id && !active) throw bad('Anda tidak boleh menyahaktifkan akaun sendiri');
  await tx(async (c) => {
    const { rows: [before] } = await c.query('SELECT * FROM users WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!before) throw notFound('Pengguna tidak dijumpai');
    await c.query('UPDATE users SET is_active=$2, updated_at=now() WHERE id=$1', [id, active]);
    if (!active) await c.query('DELETE FROM sessions WHERE user_id=$1', [id]);
    await audit(c, req, { action: active ? 'AKTIFKAN_PENGGUNA' : 'NYAHAKTIF_PENGGUNA', entity: 'users', entityId: id,
      before: { is_active: before.is_active }, after: { is_active: active } });
  });
  res.json({ ok: true });
});

router.post('/:id/reset-password', async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const pw = validatePassword(req.body.password);
  const hash = await bcrypt.hash(pw, 12);
  await tx(async (c) => {
    const r = await c.query('UPDATE users SET password_hash=$2, must_change_password=TRUE, failed_logins=0, locked_until=NULL, updated_at=now() WHERE id=$1 AND deleted_at IS NULL', [id, hash]);
    if (!r.rowCount) throw notFound('Pengguna tidak dijumpai');
    await c.query('DELETE FROM sessions WHERE user_id=$1', [id]);
    await audit(c, req, { action: 'SET_SEMULA_KATA_LALUAN', entity: 'users', entityId: id });
  });
  res.json({ ok: true });
});

module.exports = router;

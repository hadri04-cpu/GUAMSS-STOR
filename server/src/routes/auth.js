const express = require('express');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const { pool, query } = require('../db');
const config = require('../config');
const { COOKIE, hashToken, requireAuth } = require('../middleware/auth');
const { AppError, bad } = require('../errors');
const { audit } = require('../services/audit');
const { validatePassword } = require('../services/password');

const router = express.Router();
const MAX_FAILS = 5;
const DUMMY_HASH = bcrypt.hashSync('dummy-password-x', 10);
const LOCK_MINUTES = 15;

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, limit: process.env.NODE_ENV === 'test' ? 1000 : 30,
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Terlalu banyak cubaan log masuk. Sila cuba sebentar lagi.' },
});

router.post('/login', loginLimiter, async (req, res) => {
  const username = String(req.body.username || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (!username || !password) throw bad('ID pengguna dan kata laluan wajib diisi');
  const { rows } = await query(
    `SELECT u.*, r.code AS role FROM users u JOIN roles r ON r.id=u.role_id WHERE lower(u.username)=$1 AND u.deleted_at IS NULL`, [username]);
  const user = rows[0];
  const generic = new AppError(401, 'ID pengguna atau kata laluan tidak sah');
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH); // masa respons seragam
    await audit(null, req, { action: 'LOG_MASUK_GAGAL', entity: 'users', after: { username } });
    throw generic;
  }
  if (!user.is_active) throw new AppError(403, 'Akaun anda telah dinyahaktifkan. Sila hubungi Admin.');
  if (user.locked_until && new Date(user.locked_until) > new Date()) {
    throw new AppError(423, `Akaun dikunci sementara kerana terlalu banyak cubaan gagal. Cuba semula selepas ${LOCK_MINUTES} minit.`);
  }
  const ok = await bcrypt.compare(password, user.password_hash);
  if (!ok) {
    const fails = user.failed_logins + 1;
    await query(`UPDATE users SET failed_logins=$2, locked_until=$3 WHERE id=$1`,
      [user.id, fails >= MAX_FAILS ? 0 : fails, fails >= MAX_FAILS ? new Date(Date.now() + LOCK_MINUTES * 60000) : null]);
    await audit(null, { ...req, user: { id: user.id, username: user.username } }, { action: 'LOG_MASUK_GAGAL', entity: 'users', entityId: user.id });
    throw generic;
  }
  const { rows: s } = await query('SELECT session_hours FROM store_settings WHERE id=1');
  const hours = (s[0] && s[0].session_hours) || 8;
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + hours * 3600 * 1000);
  await query(`INSERT INTO sessions(id, user_id, expires_at, ip, user_agent) VALUES ($1,$2,$3,$4,$5)`,
    [hashToken(token), user.id, expires, req.ip, String(req.headers['user-agent'] || '').slice(0, 300)]);
  await query(`UPDATE users SET failed_logins=0, locked_until=NULL, last_login_at=now() WHERE id=$1`, [user.id]);
  await query(`DELETE FROM sessions WHERE expires_at < now()`);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', secure: config.cookieSecure, expires, path: '/' });
  await audit(null, { ...req, user }, { action: 'LOG_MASUK', entity: 'users', entityId: user.id });
  res.json({ ok: true, must_change_password: user.must_change_password });
});

router.post('/logout', async (req, res) => {
  if (req.sessionId) {
    await query('DELETE FROM sessions WHERE id=$1', [req.sessionId]);
    await audit(null, req, { action: 'LOG_KELUAR', entity: 'users', entityId: req.user.id });
  }
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', requireAuth, async (req, res) => {
  const { sid, expires_at, is_active, ...user } = req.user;
  res.json({ user });
});

router.post('/change-password', requireAuth, async (req, res) => {
  const { current_password, new_password } = req.body;
  const { rows } = await query('SELECT password_hash FROM users WHERE id=$1', [req.user.id]);
  if (!(await bcrypt.compare(String(current_password || ''), rows[0].password_hash))) throw bad('Kata laluan semasa tidak tepat');
  validatePassword(new_password);
  const hash = await bcrypt.hash(new_password, 12);
  await query('UPDATE users SET password_hash=$2, must_change_password=FALSE, updated_at=now() WHERE id=$1', [req.user.id, hash]);
  // tamatkan sesi lain
  await pool.query('DELETE FROM sessions WHERE user_id=$1 AND id<>$2', [req.user.id, req.sessionId]);
  await audit(null, req, { action: 'TUKAR_KATA_LALUAN', entity: 'users', entityId: req.user.id });
  res.json({ ok: true });
});

module.exports = router;

const crypto = require('crypto');
const { pool } = require('../db');
const { AppError, forbidden } = require('../errors');

const COOKIE = 'estor_sid';
const hashToken = (t) => crypto.createHash('sha256').update(t).digest('hex');

async function loadSession(req, _res, next) {
  const token = req.cookies && req.cookies[COOKIE];
  if (!token) return next();
  const { rows } = await pool.query(
    `SELECT s.id AS sid, s.expires_at, u.id, u.username, u.full_name, u.position, u.staff_category, u.email,
            u.department_id, d.name AS department_name, u.is_active, u.must_change_password, r.code AS role, r.name AS role_name
     FROM sessions s JOIN users u ON u.id=s.user_id JOIN roles r ON r.id=u.role_id
     LEFT JOIN departments d ON d.id=u.department_id
     WHERE s.id=$1 AND s.expires_at > now() AND u.deleted_at IS NULL`, [hashToken(token)]);
  const row = rows[0];
  if (row && row.is_active) {
    req.user = row;
    req.sessionId = row.sid;
    // kemas kini last_seen sekali-sekala sahaja
    pool.query(`UPDATE sessions SET last_seen=now() WHERE id=$1 AND last_seen < now() - interval '1 minute'`, [row.sid]).catch(() => {});
  }
  next();
}

function requireAuth(req, _res, next) {
  if (!req.user) return next(new AppError(401, 'Sila log masuk semula'));
  next();
}

/** Benarkan hanya peranan tertentu: requireRole('ADMIN','PENYELARAS') */
function requireRole(...roles) {
  return (req, _res, next) => {
    if (!req.user) return next(new AppError(401, 'Sila log masuk semula'));
    if (!roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}

const isStaff = (user) => user && (user.role === 'ADMIN' || user.role === 'PENYELARAS');

module.exports = { COOKIE, hashToken, loadSession, requireAuth, requireRole, isStaff };

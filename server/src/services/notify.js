const { pool } = require('../db');

async function notifyUsers(db, userIds, { type, title, message, link, dedupeKey }) {
  const ids = [...new Set(userIds.filter(Boolean))];
  for (const uid of ids) {
    if (dedupeKey) {
      const ex = await (db || pool).query('SELECT 1 FROM notifications WHERE user_id=$1 AND dedupe_key=$2', [uid, dedupeKey]);
      if (ex.rowCount) continue;
    }
    await (db || pool).query(
      `INSERT INTO notifications(user_id, type, title, message, link, dedupe_key) VALUES ($1,$2,$3,$4,$5,$6)`,
      [uid, type, title, message || null, link || null, dedupeKey || null]
    );
  }
}

async function notifyRoles(db, roleCodes, payload) {
  const { rows } = await (db || pool).query(
    `SELECT u.id FROM users u JOIN roles r ON r.id=u.role_id
     WHERE r.code = ANY($1) AND u.is_active AND u.deleted_at IS NULL`, [roleCodes]);
  await notifyUsers(db, rows.map((r) => r.id), payload);
}

module.exports = { notifyUsers, notifyRoles };

const { pool } = require('../db');

function clean(obj) {
  if (!obj) return null;
  const copy = { ...obj };
  delete copy.password_hash;
  return copy;
}

/** Rekod audit. `db` boleh jadi client transaksi supaya audit turut di-rollback jika gagal. */
async function audit(db, req, { action, entity, entityId, refNo, before, after }) {
  const user = req && req.user;
  await (db || pool).query(
    `INSERT INTO audit_logs(user_id, username, action, entity, entity_id, ref_no, before_data, after_data, ip)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [user ? user.id : null, user ? user.username : null, action, entity || null,
      entityId != null ? String(entityId) : null, refNo || null,
      before ? JSON.stringify(clean(before)) : null, after ? JSON.stringify(clean(after)) : null,
      req ? (req.ip || null) : null]
  );
}

module.exports = { audit };

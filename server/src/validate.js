const { bad } = require('./errors');

const isBlank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

function str(v, label, { required = false, max = 500 } = {}) {
  if (isBlank(v)) {
    if (required) throw bad(`${label} wajib diisi`);
    return null;
  }
  const s = String(v).trim();
  if (s.length > max) throw bad(`${label} melebihi ${max} aksara`);
  return s;
}

function num(v, label, { required = false, min, max, positive = false, integer = false } = {}) {
  if (isBlank(v)) {
    if (required) throw bad(`${label} wajib diisi`);
    return null;
  }
  const n = Number(v);
  if (!Number.isFinite(n)) throw bad(`${label} mestilah nombor yang sah`);
  if (positive && n <= 0) throw bad(`${label} mestilah melebihi 0`);
  if (min !== undefined && n < min) throw bad(`${label} tidak boleh kurang daripada ${min}`);
  if (max !== undefined && n > max) throw bad(`${label} tidak boleh melebihi ${max}`);
  if (integer && !Number.isInteger(n)) throw bad(`${label} mestilah nombor bulat`);
  return n;
}

function int(v, label, opts = {}) {
  return num(v, label, { ...opts, integer: true });
}

function date(v, label, { required = false, notFuture = false } = {}) {
  if (isBlank(v)) {
    if (required) throw bad(`${label} wajib diisi`);
    return null;
  }
  const s = String(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s + 'T00:00:00Z'))) throw bad(`${label} tidak sah`);
  if (notFuture && s > today()) throw bad(`${label} tidak boleh melebihi tarikh hari ini`);
  return s;
}

function oneOf(v, label, allowed, { required = false } = {}) {
  if (isBlank(v)) {
    if (required) throw bad(`${label} wajib diisi`);
    return null;
  }
  if (!allowed.includes(v)) throw bad(`${label} tidak sah`);
  return v;
}

function today() {
  // Tarikh tempatan Malaysia (UTC+8)
  const d = new Date(Date.now() + 8 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

function round(n, dp = 4) {
  const f = 10 ** dp;
  return Math.round((n + Number.EPSILON) * f) / f;
}

module.exports = { str, num, int, date, oneOf, today, round, isBlank };

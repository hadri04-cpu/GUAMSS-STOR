process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://estor:estor@localhost:5432/estor_test';
process.env.ADMIN_PASSWORD = 'Admin1234';
const path = require('path');
const os = require('os');
process.env.UPLOAD_DIR = path.join(os.tmpdir(), 'estor-test-uploads');
process.env.BACKUP_DIR = path.join(os.tmpdir(), 'estor-test-backups');

const { pool } = require('../src/db');
const { migrate } = require('../src/migrate');
const { seedBase } = require('../src/seed');
const { createApp } = require('../src/app');

async function resetDb() {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await migrate({ silent: true });
  await seedBase({ silent: true });
}

async function startServer() {
  const app = createApp();
  return new Promise((resolve) => {
    const server = app.listen(0, () => resolve({ server, base: `http://127.0.0.1:${server.address().port}` }));
  });
}

class Client {
  constructor(base) { this.base = base; this.cookie = ''; }
  async req(method, url, body, { raw = false, form } = {}) {
    const headers = { 'X-Requested-With': 'estor' };
    if (this.cookie) headers.Cookie = this.cookie;
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(this.base + url, { method, headers, body: payload });
    const sc = res.headers.get('set-cookie');
    if (sc) this.cookie = sc.split(';')[0];
    if (raw) return res;
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  }
  get(u) { return this.req('GET', u); }
  post(u, b) { return this.req('POST', u, b ?? {}); }
  put(u, b) { return this.req('PUT', u, b); }
  async login(username, password) {
    const r = await this.post('/api/auth/login', { username, password });
    if (r.status !== 200) throw new Error(`Login ${username} gagal: ${JSON.stringify(r.data)}`);
    return r;
  }
}

module.exports = { resetDb, startServer, Client, pool };

/**
 * Ujian regresi daripada semakan sistem:
 *  - transaksi keluar bertarikh lampau tidak boleh menjadikan baki negatif pada mana-mana tarikh
 *  - kad stok / sejarah dipaparkan mengikut tarikh dengan baki berjalan yang betul
 *  - pengeluaran separa: baki kelulusan boleh dikeluarkan kemudian atau ditutup
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { resetDb, startServer, Client, pool } = require('./helpers');

let server; let coord; let guru;
const ids = {};
const nowMy = new Date(Date.now() + 8 * 3600e3).toISOString();
// Tarikh ujian (Feb–Mei) mesti sudah berlalu; jika belum, gunakan tahun lepas.
const year = Number(nowMy.slice(0, 4)) - (Number(nowMy.slice(5, 7)) < 6 ? 1 : 0);
const d = (mmdd) => `${year}-${mmdd}`;
const qty = async (id) => (await coord.get(`/api/items/${id}`)).data.current_qty;

before(async () => {
  await resetDb();
  let base;
  ({ server, base } = await startServer());
  const admin = new Client(base); await admin.login('admin', 'Admin1234');
  const roles = (await admin.get('/api/users/roles')).data;
  const rid = (c) => roles.find((r) => r.code === c).id;
  await admin.post('/api/users', { username: 'penyelaras', full_name: 'Penyelaras', role_id: rid('PENYELARAS'), password: 'Mula1234' });
  await admin.post('/api/users', { username: 'guru1', full_name: 'Guru', role_id: rid('PENGGUNA'), password: 'Mula1234' });
  coord = new Client(base); await coord.login('penyelaras', 'Mula1234');
  guru = new Client(base); await guru.login('guru1', 'Mula1234');
  ids.cat = (await coord.post('/api/master/categories', { code: 'AT', name: 'Alat Tulis' })).data.id;
  const mk = async (code) => (await coord.post('/api/items', { name: `Stok ${code}`, stock_code: code, category_id: ids.cat, unit: 'Unit' })).data.id;
  ids.a = await mk('R-A');
  ids.b = await mk('R-B');
});

after(async () => { server.close(); await pool.end(); });

test('Keluaran bertarikh sebelum penerimaan ditolak (baki tidak negatif mengikut tarikh)', async () => {
  assert.equal((await coord.post('/api/receipts', { receipt_date: d('03-01'), items: [{ item_id: ids.a, qty: 100, unit_price: 10 }] })).status, 201);
  const early = await coord.post('/api/issues', { issue_date: d('02-01'), recipient_name: 'X', items: [{ item_id: ids.a, qty: 50 }] });
  assert.equal(early.status, 409, JSON.stringify(early.data));
  assert.match(early.data.error, /tidak mencukupi/);
  assert.equal(await qty(ids.a), 100);
  // Pada tarikh penerimaan atau selepasnya dibenarkan
  assert.equal((await coord.post('/api/issues', { issue_date: d('03-01'), recipient_name: 'X', items: [{ item_id: ids.a, qty: 30 }] })).status, 201);
});

test('Keluaran bertarikh lampau tidak boleh menyebabkan baki negatif pada tarikh kemudian', async () => {
  // Lejar A: +100 (1 Mac), -30 (1 Mac). Tambah: -60 (15 Apr) -> baki 10.
  assert.equal((await coord.post('/api/issues', { issue_date: d('04-15'), recipient_name: 'X', items: [{ item_id: ids.a, qty: 60 }] })).status, 201);
  // Terima 50 pada 1 Mei -> baki semasa 60, tetapi baki pada 15 Apr hanya 10.
  assert.equal((await coord.post('/api/receipts', { receipt_date: d('05-01'), items: [{ item_id: ids.a, qty: 50, unit_price: 10 }] })).status, 201);
  assert.equal(await qty(ids.a), 60);
  // Keluar 20 bertarikh 2 Mac akan menjadikan baki 15 Apr = -10 -> ditolak
  const r = await coord.post('/api/issues', { issue_date: d('03-02'), recipient_name: 'X', items: [{ item_id: ids.a, qty: 20 }] });
  assert.equal(r.status, 409);
  assert.match(r.data.error, /Maksimum boleh dikeluarkan pada tarikh ini: 10 /);
  // 10 dibenarkan (baki 15 Apr menjadi 0)
  assert.equal((await coord.post('/api/issues', { issue_date: d('03-02'), recipient_name: 'X', items: [{ item_id: ids.a, qty: 10 }] })).status, 201);
  assert.equal(await qty(ids.a), 50);
});

test('Kad stok & sejarah: susunan tarikh dan baki berjalan betul', async () => {
  const ps3 = (await coord.get(`/api/documents/kewps3/${ids.a}?year=${year}`)).data;
  const rows = ps3.sections[0].rows.slice(1);
  const dates = rows.map((x) => x.date);
  assert.deepEqual(dates, [...dates].sort(), 'tarikh mesti menaik');
  for (const x of rows) assert.ok(x.bal_qty >= 0, `baki negatif pada ${x.date}`);
  assert.equal(rows.at(-1).bal_qty, 50);
  const txns = (await coord.get(`/api/items/${ids.a}/transactions`)).data;
  assert.ok(txns.every((t) => t.balance_qty >= 0));
  assert.equal(txns.at(-1).balance_qty, 50);
  const { positionByItem } = require('../src/services/ledger');
  for (const to of ['02-15', '03-01', '03-02', '04-15']) {
    const [p] = await positionByItem({ from: `${year}-01-01`, to: d(to), itemId: ids.a });
    assert.ok(p.close_qty >= 0, `kedudukan pada ${to} negatif: ${p.close_qty}`);
  }
});

test('Pengeluaran separa: baki kelulusan boleh dikeluarkan kemudian', async () => {
  const today = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
  await coord.post('/api/receipts', { receipt_date: today, items: [{ item_id: ids.b, qty: 20, unit_price: 2 }] });
  const rq = (await guru.post('/api/requests', { purpose: 'Ujian', items: [{ item_id: ids.b, qty_requested: 10 }], submit: true })).data;
  let r = (await coord.get(`/api/requests/${rq.id}`)).data;
  assert.equal((await coord.post(`/api/requests/${rq.id}/decide`, { decision: 'LULUS', version: r.version })).status, 200);
  const riId = r.items[0].id;
  assert.equal((await coord.post(`/api/requests/${rq.id}/issue`, { items: [{ request_item_id: riId, qty: 4 }] })).status, 201);
  assert.equal((await guru.get(`/api/requests/${rq.id}`)).data.status, 'DIKELUARKAN');
  assert.equal((await guru.post(`/api/requests/${rq.id}/confirm-receipt`, {})).status, 200);
  r = (await coord.get(`/api/requests/${rq.id}`)).data;
  assert.equal(r.status, 'DILULUSKAN', 'baki 6 masih boleh dikeluarkan');
  assert.equal((await coord.post(`/api/requests/${rq.id}/issue`, {})).status, 201);
  assert.equal(await qty(ids.b), 10);
  assert.equal((await guru.post(`/api/requests/${rq.id}/confirm-receipt`, {})).status, 200);
  r = (await guru.get(`/api/requests/${rq.id}`)).data;
  assert.equal(r.status, 'SELESAI');
  assert.equal(r.items[0].qty_received, 10);
});

test('Pengeluaran separa: Penyelaras boleh menutup baki kelulusan', async () => {
  const rq = (await guru.post('/api/requests', { purpose: 'Ujian 2', items: [{ item_id: ids.b, qty_requested: 5 }], submit: true })).data;
  let r = (await coord.get(`/api/requests/${rq.id}`)).data;
  await coord.post(`/api/requests/${rq.id}/decide`, { decision: 'LULUS', version: r.version });
  await coord.post(`/api/requests/${rq.id}/issue`, { items: [{ request_item_id: r.items[0].id, qty: 2 }] });
  // Tidak boleh tutup selagi pemohon belum sahkan penerimaan
  assert.equal((await coord.post(`/api/requests/${rq.id}/cancel`, { reason: 'x' })).status, 409);
  await guru.post(`/api/requests/${rq.id}/confirm-receipt`, {});
  const c = await coord.post(`/api/requests/${rq.id}/cancel`, { reason: 'Stok tidak lagi diperlukan' });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  r = (await guru.get(`/api/requests/${rq.id}`)).data;
  assert.equal(r.status, 'SELESAI');
  assert.ok(r.approvals.some((a) => a.action === 'TUTUP_BAKI'));
  assert.equal(await qty(ids.b), 8);
});

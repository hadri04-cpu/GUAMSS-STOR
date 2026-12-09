/**
 * Ujian penerimaan sistem (Seksyen 18 keperluan GUAMSS e-STOR).
 * Dijalankan terhadap pangkalan data ujian sebenar (PostgreSQL) melalui API HTTP.
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { resetDb, startServer, Client, pool } = require('./helpers');

let server; let base;
let admin; let coord; let teacher; let teacher2;
const ids = {};
const year = Number(new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 4));
const todayStr = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);

before(async () => {
  await resetDb();
  ({ server, base } = await startServer());
  admin = new Client(base);
  await admin.login('admin', 'Admin1234');
  const roles = (await admin.get('/api/users/roles')).data;
  const roleId = (code) => roles.find((r) => r.code === code).id;
  const dep = (await admin.post('/api/master/departments', { name: 'Panitia Matematik' })).data;
  for (const [username, full_name, role, position] of [
    ['penyelaras', 'Penyelaras Ujian', 'PENYELARAS', 'Penyelaras Stor'],
    ['guru1', 'Guru Ujian', 'PENGGUNA', 'Guru'],
    ['guru2', 'Guru Ujian Dua', 'PENGGUNA', 'Guru'],
  ]) {
    const r = await admin.post('/api/users', { username, full_name, role_id: roleId(role), position, password: 'Mula1234', department_id: dep.id, staff_category: 'GURU' });
    assert.equal(r.status, 201, JSON.stringify(r.data));
  }
  coord = new Client(base); await coord.login('penyelaras', 'Mula1234');
  teacher = new Client(base); await teacher.login('guru1', 'Mula1234');
  teacher2 = new Client(base); await teacher2.login('guru2', 'Mula1234');
  ids.cat = (await coord.post('/api/master/categories', { code: 'AT', name: 'Alat Tulis' })).data.id;
  ids.loc = (await coord.post('/api/master/locations', { name: 'Stor Utama', warehouse: 'A' })).data.id;
  ids.sup = (await coord.post('/api/master/suppliers', { name: 'Syarikat Pembekal Ujian' })).data.id;
});

after(async () => {
  server.close();
  await pool.end();
});

const itemQty = async (id) => (await coord.get(`/api/items/${id}`)).data.current_qty;

test('1. Daftar stok baharu', async () => {
  const r = await coord.post('/api/items', {
    name: 'Kertas A4 80gsm', description: '500 helai/rim', stock_code: 'AT-0001', category_id: ids.cat, unit: 'Rim',
    location_id: ids.loc, warehouse: 'A', row_no: '1', rack_no: '2', level_no: '1', bin_no: '3', max_level: 500, reorder_level: 40, min_level: 30,
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.match(r.data.reg_no, /^STK-\d{5}$/);
  ids.item = r.data.id;
  const dup = await coord.post('/api/items', { name: 'X', stock_code: 'AT-0001', category_id: ids.cat, unit: 'Rim' });
  assert.equal(dup.status, 409, 'kod stok pendua mesti ditolak');
});

test('2. Rekod penerimaan 100 unit', async () => {
  const r = await coord.post('/api/receipts', {
    receipt_date: todayStr, supplier_id: ids.sup, order_no: 'NP-001', delivery_no: 'DO-001', receipt_type: 'Pembelian',
    items: [{ item_id: ids.item, qty: 100, unit_price: 12.5 }], idempotency_key: 'rcpt-1',
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.match(r.data.receipt_no, new RegExp(`^TR-${year}-\\d{5}$`));
  ids.receipt = r.data.id;
  assert.equal(await itemQty(ids.item), 100);
  const item = (await coord.get(`/api/items/${ids.item}`)).data;
  assert.equal(item.current_value, 1250);
});

test('Transaksi berganda dihalang (kunci idempotensi)', async () => {
  const r = await coord.post('/api/receipts', {
    receipt_date: todayStr, items: [{ item_id: ids.item, qty: 100, unit_price: 12.5 }], idempotency_key: 'rcpt-1',
  });
  assert.equal(r.data.duplicate, true);
  assert.equal(await itemQty(ids.item), 100, 'baki tidak berubah');
});

test('3 & 4. Rekod pengeluaran 20 unit, baki menjadi 80', async () => {
  const r = await coord.post('/api/issues', {
    issue_date: todayStr, recipient_name: 'Pejabat', department_name: 'Pentadbiran', bpsi_no: 'BPSI-01',
    items: [{ item_id: ids.item, qty: 20 }],
  });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  ids.directIssue = r.data.id;
  assert.equal(await itemQty(ids.item), 80);
  const item = (await coord.get(`/api/items/${ids.item}`)).data;
  assert.equal(item.current_value, 1000);
});

test('Stok tidak mencukupi ditolak', async () => {
  const r = await coord.post('/api/issues', { recipient_name: 'X', items: [{ item_id: ids.item, qty: 81 }] });
  assert.equal(r.status, 409);
  assert.match(r.data.error, /tidak mencukupi/);
  assert.equal(await itemQty(ids.item), 80);
});

test('5 & 6. Guru membuat permohonan; Penyelaras menerima notifikasi', async () => {
  const cat = await teacher.get('/api/items');
  assert.equal(cat.status, 200);
  assert.ok(cat.data.length >= 1);
  assert.equal(cat.data[0].current_value, undefined, 'guru tidak melihat nilai kewangan');
  const r = await teacher.post('/api/requests', { purpose: 'Kegunaan kelas 5 Sains', items: [{ item_id: ids.item, qty_requested: 30 }], submit: true });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  assert.equal(r.data.status, 'DIHANTAR');
  assert.match(r.data.request_no, new RegExp(`^PS-${year}-`));
  ids.request = r.data.id;
  const n = await coord.get('/api/notifications');
  assert.ok(n.data.items.some((x) => x.type === 'PERMOHONAN_BAHARU' && x.message.includes('Guru Ujian')));
  assert.equal(await itemQty(ids.item), 80, 'baki tidak berkurang semasa permohonan dihantar');
});

test('7. Penyelaras meluluskan (sebahagian) permohonan', async () => {
  const rq = (await coord.get(`/api/requests/${ids.request}`)).data;
  assert.equal((await teacher.post(`/api/requests/${ids.request}/decide`, { decision: 'LULUS' })).status, 403, 'guru tidak boleh lulus');
  const r = await coord.post(`/api/requests/${ids.request}/decide`, {
    decision: 'LULUS', notes: 'Diluluskan 25 sahaja', version: rq.version, items: [{ id: rq.items[0].id, qty_approved: 25 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.status, 'DILULUSKAN_SEBAHAGIAN');
  assert.equal(await itemQty(ids.item), 80, 'baki tidak berkurang semasa kelulusan');
  const n = await teacher.get('/api/notifications');
  assert.ok(n.data.items.some((x) => x.type === 'PERMOHONAN_DILULUSKAN'));
  const again = await coord.post(`/api/requests/${ids.request}/decide`, { decision: 'TOLAK', notes: 'x' });
  assert.equal(again.status, 409, 'keputusan berganda dihalang');
});

test('8 & 9. Proses pengeluaran; baki dikemas kini (80 - 25 = 55); pemohon sahkan penerimaan', async () => {
  const r = await coord.post(`/api/requests/${ids.request}/issue`, { idempotency_key: 'req-issue-1' });
  assert.equal(r.status, 201, JSON.stringify(r.data));
  ids.reqIssue = r.data.id;
  assert.equal(await itemQty(ids.item), 55);
  const dup = await coord.post(`/api/requests/${ids.request}/issue`, {});
  assert.equal(dup.status, 409, 'pengeluaran kedua tidak dibenarkan');
  const rq = (await teacher.get(`/api/requests/${ids.request}`)).data;
  assert.equal(rq.status, 'DIKELUARKAN');
  const n = await teacher.get('/api/notifications');
  assert.ok(n.data.items.some((x) => x.type === 'PENGELUARAN_SELESAI'));
  const c = await teacher.post(`/api/requests/${ids.request}/confirm-receipt`, { items: [{ request_item_id: rq.items[0].id, qty_received: 25 }] });
  assert.equal(c.status, 200, JSON.stringify(c.data));
  assert.equal((await teacher.get(`/api/requests/${ids.request}`)).data.status, 'SELESAI');
});

test('10. Kad stok menunjukkan semua transaksi', async () => {
  const t = (await coord.get(`/api/items/${ids.item}/transactions`)).data;
  assert.deepEqual(t.map((x) => [x.txn_type, x.qty, x.balance_qty]), [['TERIMAAN', 100, 100], ['KELUARAN', 20, 80], ['KELUARAN', 25, 55]]);
  const ps3 = (await coord.get(`/api/documents/kewps3/${ids.item}?year=${year}`)).data;
  assert.equal(ps3.code, 'KEW.PS-3');
  assert.equal(ps3.sections[0].rows.length, 4); // baki b/h + 3 transaksi
  assert.equal(ps3.sections[0].rows.at(-1).bal_qty, 55);
});

test('Pembatalan transaksi melalui pelarasan (rekod asal kekal)', async () => {
  const r = await coord.post(`/api/issues/${ids.directIssue}/cancel`, { reason: 'Salah rekod' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.adjustment_no, /^PL-/);
  assert.equal(await itemQty(ids.item), 75);
  const again = await coord.post(`/api/issues/${ids.directIssue}/cancel`, { reason: 'x' });
  assert.equal(again.status, 409);
  const issue = (await coord.get(`/api/issues/${ids.directIssue}`)).data;
  assert.equal(issue.status, 'DIBATALKAN');
  // Pembatalan penerimaan yang stoknya telah dikeluarkan mesti ditolak
  const rc = await coord.post(`/api/receipts/${ids.receipt}/cancel`, { reason: 'uji' });
  assert.equal(rc.status, 409);
  // Lejar tidak boleh dipadam terus
  await assert.rejects(pool.query('DELETE FROM stock_transactions'), /tidak boleh diubah/);
  // Pelarasan manual
  const adj = await coord.post('/api/adjustments', { item_id: ids.item, adj_type: 'KURANG', qty: 5, reason: 'Rosak semasa verifikasi' });
  assert.equal(adj.status, 201, JSON.stringify(adj.data));
  assert.equal(await itemQty(ids.item), 70);
  const item = (await coord.get(`/api/items/${ids.item}`)).data;
  assert.equal(item.current_value, 875);
});

test('Dua pengguna membuat transaksi serentak — tiada baki negatif', async () => {
  // Baki 70. Dua pengeluaran 50 serentak: hanya satu boleh berjaya.
  const coord2 = new Client(base);
  await coord2.login('penyelaras', 'Mula1234');
  const [a, b] = await Promise.all([
    coord.post('/api/issues', { recipient_name: 'A', items: [{ item_id: ids.item, qty: 50 }] }),
    coord2.post('/api/issues', { recipient_name: 'B', items: [{ item_id: ids.item, qty: 50 }] }),
  ]);
  const statuses = [a.status, b.status].sort();
  assert.deepEqual(statuses, [201, 409], JSON.stringify([a.data, b.data]));
  assert.equal(await itemQty(ids.item), 20);
  // Banyak penerimaan serentak: semua mesti dikira
  await Promise.all(Array.from({ length: 10 }, (_, i) => (i % 2 ? coord : coord2).post('/api/receipts', {
    receipt_date: todayStr, items: [{ item_id: ids.item, qty: 1, unit_price: 12.5 }],
  })));
  assert.equal(await itemQty(ids.item), 30);
  // Semak konsistensi lejar dengan baki
  const { rows: [chk] } = await pool.query(`SELECT i.current_qty, (SELECT SUM(direction*qty) FROM stock_transactions WHERE item_id=i.id) AS ledger,
    (SELECT balance_qty FROM stock_transactions WHERE item_id=i.id ORDER BY id DESC LIMIT 1) AS last_bal FROM stock_items i WHERE id=$1`, [ids.item]);
  assert.equal(chk.current_qty, chk.ledger);
  assert.equal(chk.current_qty, chk.last_bal);
  const { rows: neg } = await pool.query('SELECT count(*)::int AS n FROM stock_transactions WHERE balance_qty < 0');
  assert.equal(neg[0].n, 0);
});

test('Stok minimum mencetuskan notifikasi & dashboard', async () => {
  // baki 30 = paras minimum 30 telah dilintasi sebelum ini (70->20). Semak notifikasi.
  const n = await coord.get('/api/notifications');
  assert.ok(n.data.items.some((x) => x.type === 'STOK_MINIMUM'));
  const d = (await coord.get('/api/dashboard')).data;
  assert.equal(d.stats.item_types, 1);
  assert.equal(d.stats.below_min, 1);
  assert.ok(d.months.length === 12);
  const td = (await teacher.get('/api/dashboard')).data;
  assert.equal(td.role, 'PENGGUNA');
});

test('11. Jana KEW.PS-1, PS-3, PS-4, PS-8, PS-14 (JSON, PDF, Excel)', async () => {
  const urls = [
    `/api/documents/kewps1/${ids.receipt}`, `/api/documents/kewps3/${ids.item}?year=${year}`, `/api/documents/kewps4?year=${year}`,
    `/api/documents/kewps8/${ids.request}`, `/api/documents/kewps14?year=${year}`,
  ];
  for (const u of urls) {
    const j = await coord.get(u);
    assert.equal(j.status, 200, `${u} ${JSON.stringify(j.data)}`);
    assert.ok(j.data.code.startsWith('KEW.PS'));
    assert.ok(j.data.signatures.length > 0);
    const sep = u.includes('?') ? '&' : '?';
    const pdf = await coord.req('GET', `${u}${sep}format=pdf`, undefined, { raw: true });
    assert.equal(pdf.status, 200);
    const buf = Buffer.from(await pdf.arrayBuffer());
    assert.equal(buf.subarray(0, 4).toString(), '%PDF');
    // Kaki halaman tidak boleh mencetuskan halaman kosong tambahan.
    const pages = (buf.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
    assert.ok(pages <= 2, `${u}: ${pages} halaman untuk dokumen kecil`);
    const xl = await coord.req('GET', `${u}${sep}format=xlsx`, undefined, { raw: true });
    assert.equal(xl.status, 200);
    assert.equal(Buffer.from(await xl.arrayBuffer()).subarray(0, 2).toString(), 'PK');
  }
  const ps8 = (await coord.get(`/api/documents/kewps8/${ids.request}`)).data;
  const row = ps8.sections[0].rows[0];
  assert.deepEqual([row.qty_requested, row.qty_approved, row.qty_issued, row.qty_received], [30, 25, 25, 25]);
  // Guru boleh jana KEW.PS-8 sendiri tetapi bukan milik orang lain / dokumen lain
  assert.equal((await teacher.get(`/api/documents/kewps8/${ids.request}`)).status, 200);
  assert.equal((await teacher2.get(`/api/documents/kewps8/${ids.request}`)).status, 404);
  assert.equal((await teacher.get(`/api/documents/kewps14?year=${year}`)).status, 403);
  const ps14 = (await coord.get(`/api/documents/kewps14?year=${year}`)).data;
  const r = ps14.sections[0].rows[0];
  const qIn = [r.in1, r.in2, r.in3, r.in4].reduce((a, b) => a + b, 0);
  const qOut = [r.out1, r.out2, r.out3, r.out4].reduce((a, b) => a + b, 0);
  assert.equal(qIn, 110);
  assert.equal(qOut, 75); // 20 + 25 + 50 - 20 (batal)
  assert.equal(r.bf_qty + qIn - qOut + r.adj_qty, 30);
  assert.equal(r.close_qty, 30);
});

test('12. Laporan suku tahunan & semua laporan', async () => {
  const month = Number(todayStr.slice(5, 7));
  const quarter = Math.floor((month - 1) / 3) + 1;
  const q = (await coord.get(`/api/documents/reports/suku?year=${year}&quarter=${quarter}`)).data;
  assert.equal(q.sections[0].rows[0].close_qty, 30);
  assert.equal(q.sections[0].rows[0].in_qty, 110);
  const otherQ = quarter === 1 ? 2 : 1;
  const q2 = (await coord.get(`/api/documents/reports/suku?year=${year}&quarter=${otherQ}`)).data;
  assert.equal(q2.sections[0].rows[0].in_qty, 0);
  const list = (await coord.get('/api/documents/reports')).data;
  assert.equal(list.length, 12);
  for (const { key } of list) {
    const r = await coord.get(`/api/documents/reports/${key}?year=${year}`);
    assert.equal(r.status, 200, `${key}: ${JSON.stringify(r.data)}`);
    const pdf = await coord.req('GET', `/api/documents/reports/${key}?year=${year}&format=pdf`, undefined, { raw: true });
    assert.equal(pdf.status, 200, key);
  }
});

test('13. Akses mengikut peranan', async () => {
  const anon = new Client(base);
  assert.equal((await anon.get('/api/items')).status, 401);
  assert.equal((await teacher.get('/api/users')).status, 403);
  assert.equal((await teacher.get('/api/receipts')).status, 403);
  assert.equal((await teacher.post('/api/receipts', { items: [] })).status, 403);
  assert.equal((await teacher.post('/api/issues', {})).status, 403);
  assert.equal((await teacher.get('/api/audit')).status, 403);
  assert.equal((await coord.get('/api/audit')).status, 403);
  assert.equal((await coord.get('/api/users')).status, 403);
  assert.equal((await admin.post('/api/receipts', { items: [] })).status, 403, 'admin tidak merekod transaksi stok');
  assert.equal((await teacher2.get(`/api/requests/${ids.request}`)).status, 403, 'guru tidak boleh lihat permohonan orang lain');
  // CSRF: tanpa header khas ditolak
  const res = await fetch(`${base}/api/auth/logout`, { method: 'POST', headers: { Cookie: teacher.cookie } });
  assert.equal(res.status, 403);
  // Nyahaktif pengguna -> sesi tamat
  const users = (await admin.get('/api/users')).data;
  const g2 = users.find((u) => u.username === 'guru2');
  await admin.post(`/api/users/${g2.id}/status`, { is_active: false });
  assert.equal((await teacher2.get('/api/items')).status, 401);
  const relog = await new Client(base).post('/api/auth/login', { username: 'guru2', password: 'Mula1234' });
  assert.equal(relog.status, 403);
  // Kata laluan disimpan sebagai hash
  const { rows } = await pool.query(`SELECT password_hash FROM users WHERE username='guru1'`);
  assert.match(rows[0].password_hash, /^\$2[aby]\$12\$/);
});

test('14. Audit log merekod aktiviti dengan data sebelum/selepas', async () => {
  const logs = (await admin.get('/api/audit')).data;
  const actions = new Set(logs.map((l) => l.action));
  for (const a of ['DAFTAR_STOK', 'SAHKAN_PENERIMAAN', 'SAHKAN_PENGELUARAN', 'HANTAR_PERMOHONAN', 'KEPUTUSAN_LULUS_SEBAHAGIAN', 'BATAL_PENGELUARAN', 'PELARASAN_STOK', 'LOG_MASUK']) {
    assert.ok(actions.has(a), `audit ${a}`);
  }
  const dec = logs.find((l) => l.action === 'KEPUTUSAN_LULUS_SEBAHAGIAN');
  assert.equal(dec.before_data.status, 'DIHANTAR');
  assert.equal(dec.after_data.status, 'DILULUSKAN_SEBAHAGIAN');
  assert.equal(dec.username, 'penyelaras');
  await assert.rejects(pool.query('UPDATE audit_logs SET action=$1', ['X']), /tidak boleh diubah/);
});

test('15. Sandaran dan pemulihan data', async () => {
  const b = await admin.post('/api/backups', { notes: 'ujian' });
  assert.equal(b.status, 201, JSON.stringify(b.data));
  // ubah data selepas sandaran
  await coord.post('/api/receipts', { receipt_date: todayStr, items: [{ item_id: ids.item, qty: 70, unit_price: 12.5 }] });
  assert.equal(await itemQty(ids.item), 100);
  const bad = await admin.post('/api/backups/restore', { backup_id: b.data.id });
  assert.equal(bad.status, 400, 'perlu pengesahan');
  const r = await admin.post('/api/backups/restore', { backup_id: b.data.id, confirm: 'PULIHKAN' });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  // semua sesi dibatalkan; log masuk semula
  await coord.login('penyelaras', 'Mula1234');
  assert.equal(await itemQty(ids.item), 30);
  const t = (await coord.get(`/api/items/${ids.item}/transactions`)).data;
  assert.equal(t.at(-1).balance_qty, 30);
  // jujukan ID diteruskan dengan betul selepas pemulihan
  const after = await coord.post('/api/receipts', { receipt_date: todayStr, items: [{ item_id: ids.item, qty: 5, unit_price: 12.5 }] });
  assert.equal(after.status, 201, JSON.stringify(after.data));
  assert.equal(await itemQty(ids.item), 35);
  await admin.login('admin', 'Admin1234');
  const logs = (await admin.get('/api/audit?action=PULIH_DATA')).data;
  assert.equal(logs.length, 1);
});

test('Tutup tahun kewangan: baki dibawa hadapan dan transaksi dikunci', async () => {
  const closeY = year - 1;
  await admin.post('/api/periods', { year: closeY });
  const r = await coord.post(`/api/periods/${closeY}/close`, { confirm: `TUTUP ${closeY}` });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const back = await coord.post('/api/receipts', { receipt_date: `${closeY}-12-15`, items: [{ item_id: ids.item, qty: 1, unit_price: 1 }] });
  assert.equal(back.status, 409);
  assert.match(back.data.error, /ditutup/);
});

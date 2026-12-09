/**
 * Transaksi DEMO: dijana melalui API sebenar (enjin stok, lejar, audit & notifikasi yang sama
 * seperti penggunaan biasa) supaya dashboard, kad stok dan laporan mempunyai data contoh.
 * Semua nama/pembekal ditanda "(DEMO)". Jangan jalankan pada pangkalan data produksi.
 */
const { createApp } = require('./app');
const { pool } = require('./db');

class ApiClient {
  constructor(base) { this.base = base; this.cookie = ''; }
  async req(method, url, body) {
    const headers = { 'X-Requested-With': 'estor', 'Content-Type': 'application/json' };
    if (this.cookie) headers.Cookie = this.cookie;
    const res = await fetch(this.base + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = res.headers.get('set-cookie');
    if (sc) this.cookie = sc.split(';')[0];
    const data = await res.json().catch(() => null);
    if (res.status >= 400) throw new Error(`${method} ${url} -> ${res.status}: ${JSON.stringify(data)}`);
    return data;
  }
  get(u) { return this.req('GET', u); }
  post(u, b) { return this.req('POST', u, b ?? {}); }
}

const ITEMS = [
  // [kod, nama, kategori, unit, min, menokok, maks, harga]
  ['AT-0001', 'Kertas A4 80gsm', 'AT', 'Rim', 30, 40, 400, 12.5],
  ['AT-0002', 'Pen Mata Bulat Biru', 'AT', 'Kotak', 10, 15, 100, 18.0],
  ['AT-0003', 'Fail Kotak (Box File)', 'AT', 'Unit', 20, 30, 200, 4.2],
  ['AT-0004', 'Pita Pelekat Lutsinar', 'AT', 'Gulung', 15, 20, 120, 2.8],
  ['AT-0005', 'Penanda Papan Putih', 'AT', 'Kotak', 8, 12, 60, 24.0],
  ['BP-0001', 'Cecair Pencuci Lantai 5L', 'BP', 'Botol', 6, 10, 50, 21.5],
  ['BP-0002', 'Tisu Gulung', 'BP', 'Bungkus', 10, 15, 80, 15.9],
  ['BP-0003', 'Beg Sampah Besar', 'BP', 'Bungkus', 10, 12, 60, 9.5],
  ['BK-0001', 'Toner Pencetak Laser', 'BK', 'Unit', 3, 4, 20, 185.0],
  ['BK-0002', 'Pemacu USB 32GB', 'BK', 'Unit', 5, 8, 40, 22.0],
];

// [bulan, kod, kuantiti, harga] — penerimaan; harga berbeza untuk menunjukkan penilaian purata/FIFO.
const RECEIPTS = [
  [1, 'AT-0001', 200, 12.5], [1, 'AT-0002', 40, 18.0], [1, 'AT-0003', 100, 4.2], [1, 'BP-0001', 20, 21.5],
  [1, 'BK-0001', 8, 185.0], [2, 'AT-0004', 60, 2.8], [2, 'BP-0002', 40, 15.9], [2, 'BK-0002', 20, 22.0],
  [3, 'AT-0005', 24, 24.0], [3, 'BP-0003', 30, 9.5], [4, 'AT-0001', 100, 13.0], [5, 'AT-0002', 20, 18.5],
  [6, 'BP-0001', 12, 22.0], [7, 'AT-0001', 120, 13.2], [7, 'BK-0001', 6, 189.0], [8, 'AT-0003', 40, 4.5],
  [9, 'BP-0002', 30, 16.2], [10, 'AT-0001', 80, 13.5], [10, 'AT-0005', 12, 25.0], [11, 'BK-0002', 10, 21.0],
];

// [bulan, kod, kuantiti, unit] — pengeluaran terus oleh Penyelaras.
const ISSUES = [
  [1, 'AT-0001', 40, 'Pejabat Pentadbiran (DEMO)'], [2, 'AT-0002', 12, 'Panitia Sains (DEMO)'], [2, 'BP-0001', 6, 'Pejabat Pentadbiran (DEMO)'],
  [3, 'AT-0001', 60, 'Panitia Sains (DEMO)'], [3, 'AT-0003', 30, 'Pejabat Pentadbiran (DEMO)'], [4, 'BK-0001', 4, 'Pejabat Pentadbiran (DEMO)'],
  [4, 'BP-0002', 18, 'Pejabat Pentadbiran (DEMO)'], [5, 'AT-0001', 70, 'Panitia Sains (DEMO)'], [5, 'AT-0004', 25, 'Panitia Sains (DEMO)'],
  [6, 'AT-0002', 20, 'Panitia Sains (DEMO)'], [6, 'BP-0003', 18, 'Pejabat Pentadbiran (DEMO)'], [7, 'BK-0002', 12, 'Panitia Sains (DEMO)'],
  [8, 'AT-0001', 90, 'Panitia Sains (DEMO)'], [8, 'BP-0001', 14, 'Pejabat Pentadbiran (DEMO)'], [9, 'AT-0003', 60, 'Pejabat Pentadbiran (DEMO)'],
  [9, 'AT-0005', 20, 'Panitia Sains (DEMO)'], [10, 'BK-0001', 10, 'Pejabat Pentadbiran (DEMO)'], [10, 'BP-0002', 44, 'Pejabat Pentadbiran (DEMO)'],
  [11, 'AT-0001', 110, 'Panitia Sains (DEMO)'], [11, 'AT-0004', 28, 'Panitia Sains (DEMO)'], [11, 'BP-0003', 6, 'Pejabat Pentadbiran (DEMO)'],
];

function dateIn(year, month, day, todayStr) {
  const d = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return d > todayStr ? todayStr : d;
}

async function seedDemoTransactions({ password = 'Demo1234' } = {}) {
  const { rows: [{ n }] } = await pool.query('SELECT count(*)::int AS n FROM stock_items');
  if (n > 0) { console.log('Stok sudah wujud — transaksi demo dilangkau.'); return; }

  const app = createApp();
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const coord = new ApiClient(base); await coord.post('/api/auth/login', { username: 'penyelaras', password });
    const guru = new ApiClient(base); await guru.post('/api/auth/login', { username: 'guru1', password });
    const akp = new ApiClient(base); await akp.post('/api/auth/login', { username: 'akp1', password });

    const todayStr = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
    const year = Number(todayStr.slice(0, 4));
    const curMonth = Number(todayStr.slice(5, 7));

    const cats = await coord.get('/api/master/categories');
    const locs = await coord.get('/api/master/locations');
    const sups = await coord.get('/api/master/suppliers');
    const catId = Object.fromEntries(cats.map((c) => [c.code, c.id]));
    const loc = locs[0]; const sup = sups[0];

    const itemId = {};
    let rak = 1;
    for (const [code, name, cat, unit, min, reorder, max] of ITEMS) {
      const it = await coord.post('/api/items', {
        name, stock_code: code, card_no: `KS-${code}`, category_id: catId[cat], unit, location_id: loc?.id, warehouse: 'A',
        row_no: '1', rack_no: String(rak++), level_no: '1', bin_no: '1', max_level: max, reorder_level: reorder, min_level: min,
      });
      itemId[code] = it.id;
    }

    // Gabung penerimaan & pengeluaran mengikut tarikh (penerimaan dahulu dalam bulan yang sama).
    const events = [
      ...RECEIPTS.map(([m, code, qty, price], i) => ({ m, day: 5 + (i % 3), kind: 'R', code, qty, price })),
      ...ISSUES.map(([m, code, qty, dept], i) => ({ m, day: 15 + (i % 8), kind: 'I', code, qty, dept })),
    ].filter((e) => e.m <= curMonth).sort((a, b) => a.m - b.m || a.day - b.day || (a.kind === 'R' ? -1 : 1));

    let seq = 1;
    for (const e of events) {
      const d = dateIn(year, e.m, e.day, todayStr);
      if (e.kind === 'R') {
        await coord.post('/api/receipts', {
          receipt_date: d, supplier_id: sup?.id, order_no: `NP-DEMO-${seq}`, order_date: d, delivery_no: `DO-DEMO-${seq}`,
          receipt_type: 'Pembelian', items: [{ item_id: itemId[e.code], qty: e.qty, unit_price: e.price }], idempotency_key: `demo-r-${seq}`,
        });
      } else {
        await coord.post('/api/issues', {
          issue_date: d, recipient_name: e.dept, department_name: e.dept, bpsi_no: `BPSI-DEMO-${seq}`,
          items: [{ item_id: itemId[e.code], qty: e.qty }], idempotency_key: `demo-i-${seq}`,
        });
      }
      seq++;
    }

    // Permohonan dalam pelbagai status.
    const done = await guru.post('/api/requests', { purpose: 'Bahan kelas Sains Tingkatan 4 (DEMO)', items: [{ item_id: itemId['AT-0002'], qty_requested: 3 }, { item_id: itemId['AT-0005'], qty_requested: 2 }], submit: true });
    let rq = await coord.get(`/api/requests/${done.id}`);
    await coord.post(`/api/requests/${done.id}/decide`, { decision: 'LULUS', notes: 'Diluluskan', version: rq.version, items: rq.items.map((x) => ({ id: x.id, qty_approved: x.qty_requested })) });
    await coord.post(`/api/requests/${done.id}/issue`, { idempotency_key: 'demo-rq-1' });
    rq = await guru.get(`/api/requests/${done.id}`);
    await guru.post(`/api/requests/${done.id}/confirm-receipt`, { items: rq.items.map((x) => ({ request_item_id: x.id, qty_received: x.qty_approved })) });

    const partial = await akp.post('/api/requests', { purpose: 'Kegunaan pejabat am (DEMO)', items: [{ item_id: itemId['AT-0003'], qty_requested: 10 }], submit: true });
    rq = await coord.get(`/api/requests/${partial.id}`);
    await coord.post(`/api/requests/${partial.id}/decide`, { decision: 'LULUS', notes: 'Stok terhad — diluluskan sebahagian', version: rq.version, items: [{ id: rq.items[0].id, qty_approved: 6 }] });

    const rejected = await guru.post('/api/requests', { purpose: 'Program hujung minggu (DEMO)', items: [{ item_id: itemId['BK-0001'], qty_requested: 2 }], submit: true });
    rq = await coord.get(`/api/requests/${rejected.id}`);
    await coord.post(`/api/requests/${rejected.id}/decide`, { decision: 'TOLAK', notes: 'Toner habis — sila mohon semula selepas penerimaan baharu', version: rq.version });

    await guru.post('/api/requests', { purpose: 'Peperiksaan akhir tahun (DEMO)', items: [{ item_id: itemId['AT-0001'], qty_requested: 10 }, { item_id: itemId['AT-0004'], qty_requested: 4 }], submit: true });
    await akp.post('/api/requests', { purpose: 'Pembersihan dewan (DEMO)', items: [{ item_id: itemId['BP-0002'], qty_requested: 5 }], submit: true });

    console.log(`Transaksi demo dimasukkan: ${ITEMS.length} stok, ${events.length} penerimaan/pengeluaran, 5 permohonan.`);
  } finally {
    await new Promise((r) => server.close(r));
  }
}

module.exports = { seedDemoTransactions };

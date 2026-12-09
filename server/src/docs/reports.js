/** Pembina laporan (12 jenis). Setiap laporan menghasilkan model dokumen yang sama seperti KEW.PS. */
const { query } = require('../db');
const { bad } = require('../errors');
const { positionByItem, yearlyPosition, quarterRange } = require('../services/ledger');
const { base, sig } = require('./kewps');
const { fmtDate } = require('./format');
const { round, today } = require('../validate');

const STATUS_LABEL = {
  DRAF: 'Draf', DIHANTAR: 'Dihantar', DALAM_SEMAKAN: 'Dalam Semakan', DILULUSKAN: 'Diluluskan', DILULUSKAN_SEBAHAGIAN: 'Diluluskan Sebahagian',
  DITOLAK: 'Ditolak', MENUNGGU_PENGELUARAN: 'Menunggu Pengeluaran', DIKELUARKAN: 'Dikeluarkan', SELESAI: 'Selesai', DIBATALKAN: 'Dibatalkan',
};

/** Tentukan julat tarikh daripada penapis: suku+tahun, bulan+tahun, tahun, atau tarikh mula/akhir. */
function resolveRange(q) {
  const year = parseInt(q.year || today().slice(0, 4), 10);
  if (q.quarter) {
    const qq = parseInt(q.quarter, 10);
    if (!(qq >= 1 && qq <= 4)) throw bad('Suku tahun tidak sah');
    return { ...quarterRange(year, qq), year, label: `Suku ${qq} Tahun ${year}` };
  }
  if (q.month) {
    const m = parseInt(q.month, 10);
    if (!(m >= 1 && m <= 12)) throw bad('Bulan tidak sah');
    const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
    const mm = String(m).padStart(2, '0');
    return { from: `${year}-${mm}-01`, to: `${year}-${mm}-${last}`, year, label: `Bulan ${mm}/${year}` };
  }
  if (q.from || q.to) {
    const from = q.from || '2000-01-01';
    const to = q.to || today();
    if (from > to) throw bad('Tarikh mula mesti sebelum tarikh akhir');
    return { from, to, year: parseInt(to.slice(0, 4), 10), label: `${fmtDate(from)} hingga ${fmtDate(to)}` };
  }
  return { from: `${year}-01-01`, to: `${year}-12-31`, year, label: `Tahun ${year}` };
}

function common(q) {
  return {
    categoryId: q.category_id ? parseInt(q.category_id, 10) : null,
    itemId: q.item_id ? parseInt(q.item_id, 10) : null,
    itemName: q.item_name ? `%${q.item_name}%` : null,
    department: q.department ? `%${q.department}%` : null,
  };
}

function itemFilter(c, params, alias = 'i') {
  let sql = '';
  if (c.categoryId) { params.push(c.categoryId); sql += ` AND ${alias}.category_id=$${params.length}`; }
  if (c.itemId) { params.push(c.itemId); sql += ` AND ${alias}.id=$${params.length}`; }
  if (c.itemName) { params.push(c.itemName); sql += ` AND ${alias}.name ILIKE $${params.length}`; }
  return sql;
}

const filterByName = (rows, c) => (c.itemName ? rows.filter((r) => r.name.toLowerCase().includes(c.itemName.slice(1, -1).toLowerCase())) : rows);

const REPORTS = {
  daftar: { title: 'LAPORAN DAFTAR STOK' },
  baki: { title: 'LAPORAN BAKI STOK SEMASA' },
  penerimaan: { title: 'LAPORAN PENERIMAAN STOK' },
  pengeluaran: { title: 'LAPORAN PENGELUARAN STOK' },
  permohonan: { title: 'LAPORAN PERMOHONAN STOK' },
  minimum: { title: 'LAPORAN STOK PARAS MINIMUM' },
  tidak_aktif: { title: 'LAPORAN STOK TIDAK AKTIF' },
  nilai: { title: 'LAPORAN NILAI STOK' },
  pergerakan: { title: 'LAPORAN PERGERAKAN STOK' },
  suku: { title: 'LAPORAN SUKU TAHUNAN STOK' },
  tahunan: { title: 'LAPORAN TAHUNAN STOK' },
  sejarah: { title: 'LAPORAN SEJARAH TRANSAKSI' },
};

async function buildReport(type, q, user) {
  if (!REPORTS[type]) throw bad('Jenis laporan tidak sah');
  const b = await base(user);
  const range = resolveRange(q);
  const c = common(q);
  const model = {
    ...b, code: null, title: REPORTS[type].title, subtitle: range.label, year: range.year, ref_no: null,
    info: [], sections: [], notes: [],
    signatures: [sig('Disediakan oleh', b.settings.store_officer_name, b.settings.store_officer_position)],
  };
  const params = [];
  switch (type) {
    case 'daftar': {
      const { rows } = await query(`SELECT i.*, c.name AS category_name, l.name AS location_name FROM stock_items i
        JOIN stock_categories c ON c.id=i.category_id LEFT JOIN stock_locations l ON l.id=i.location_id
        WHERE i.deleted_at IS NULL ${itemFilter(c, params)} ORDER BY c.name, i.name`, params);
      model.subtitle = `Setakat ${fmtDate(today())}`;
      model.orientation = 'landscape';
      model.sections.push({ columns: [
        { key: 'bil', label: 'Bil', width: 0.4 }, { key: 'reg_no', label: 'No. Daftar', width: 0.9 }, { key: 'card_no', label: 'No. Kad', width: 0.9 },
        { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 2.2 }, { key: 'category_name', label: 'Kategori', width: 1.2 },
        { key: 'unit', label: 'Unit', width: 0.6 }, { key: 'location_name', label: 'Lokasi', width: 1.1 },
        { key: 'max_level', label: 'Maks', width: 0.6, format: 'qty' }, { key: 'reorder_level', label: 'Menokok', width: 0.6, format: 'qty' },
        { key: 'min_level', label: 'Min', width: 0.6, format: 'qty' }, { key: 'current_qty', label: 'Baki', width: 0.6, format: 'qty' },
        { key: 'status', label: 'Status', width: 0.8 },
      ], rows: rows.map((r, i) => ({ ...r, bil: i + 1 })) });
      model.info.push(['Bilangan stok', rows.length]);
      break;
    }
    case 'baki':
    case 'nilai': {
      const { rows } = await query(`SELECT i.*, c.name AS category_name FROM stock_items i JOIN stock_categories c ON c.id=i.category_id
        WHERE i.deleted_at IS NULL ${itemFilter(c, params)} ORDER BY c.name, i.name`, params);
      model.subtitle = `Setakat ${fmtDate(today())}`;
      const total = round(rows.reduce((s, r) => s + r.current_value, 0), 2);
      if (type === 'baki') {
        model.sections.push({ columns: [
          { key: 'bil', label: 'Bil', width: 0.4 }, { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 2.4 },
          { key: 'category_name', label: 'Kategori', width: 1.2 }, { key: 'unit', label: 'Unit', width: 0.6 },
          { key: 'current_qty', label: 'Baki', width: 0.7, format: 'qty' }, { key: 'avg', label: 'Kos Purata (RM)', width: 0.9, format: 'money' },
          { key: 'current_value', label: 'Nilai (RM)', width: 1, format: 'money' }, { key: 'lvl', label: 'Paras', width: 0.8 },
        ], rows: rows.map((r, i) => ({ ...r, bil: i + 1, avg: r.current_qty > 0 ? r.current_value / r.current_qty : 0,
          lvl: r.current_qty <= 0 ? 'Habis' : r.min_level > 0 && r.current_qty <= r.min_level ? 'Minimum' : 'Normal' })),
        totals: { name: 'JUMLAH', current_value: total } });
      } else {
        const byCat = new Map();
        for (const r of rows) {
          const e = byCat.get(r.category_name) || { category_name: r.category_name, count: 0, qty: 0, value: 0 };
          e.count++; e.qty += r.current_qty; e.value += r.current_value;
          byCat.set(r.category_name, e);
        }
        model.sections.push({ title: 'Nilai Mengikut Kategori', columns: [
          { key: 'category_name', label: 'Kategori', width: 2 }, { key: 'count', label: 'Bil. Jenis Stok', width: 1, format: 'number' },
          { key: 'value', label: 'Nilai (RM)', width: 1.2, format: 'money' }, { key: 'pct', label: '% Nilai', width: 0.8 },
        ], rows: [...byCat.values()].map((e) => ({ ...e, pct: total > 0 ? `${((e.value / total) * 100).toFixed(1)}%` : '0%' })),
        totals: { category_name: 'JUMLAH', value: total } });
        model.sections.push({ title: 'Nilai Mengikut Stok', columns: [
          { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 2.4 }, { key: 'category_name', label: 'Kategori', width: 1.2 },
          { key: 'current_qty', label: 'Baki', width: 0.7, format: 'qty' }, { key: 'current_value', label: 'Nilai (RM)', width: 1, format: 'money' },
        ], rows: [...rows].sort((a, z) => z.current_value - a.current_value), totals: { name: 'JUMLAH', current_value: total } });
      }
      model.info.push(['Jumlah nilai stok (RM)', total.toFixed(2)]);
      break;
    }
    case 'penerimaan': {
      params.push(range.from, range.to);
      const { rows } = await query(`SELECT r.receipt_no, r.receipt_date, r.receipt_type, r.order_no, s.name AS supplier_name, i.stock_code, i.name, i.unit,
          ri.qty, ri.unit_price, ri.total_price, r.status FROM stock_receipt_items ri JOIN stock_receipts r ON r.id=ri.receipt_id
        JOIN stock_items i ON i.id=ri.item_id LEFT JOIN suppliers s ON s.id=r.supplier_id
        WHERE r.receipt_date BETWEEN $1 AND $2 ${itemFilter(c, params)} ORDER BY r.receipt_date, r.id`, params);
      const valid = rows.filter((r) => r.status !== 'DIBATALKAN');
      model.orientation = 'landscape';
      model.sections.push({ columns: [
        { key: 'receipt_date', label: 'Tarikh', width: 0.8, format: 'date' }, { key: 'receipt_no', label: 'No. Terimaan', width: 1.1 },
        { key: 'supplier_name', label: 'Pembekal', width: 1.6 }, { key: 'order_no', label: 'No. Pesanan', width: 1 },
        { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 2 }, { key: 'unit', label: 'Unit', width: 0.6 },
        { key: 'qty', label: 'Kuantiti', width: 0.7, format: 'qty' }, { key: 'unit_price', label: 'Harga Seunit (RM)', width: 0.9, format: 'money' },
        { key: 'total_price', label: 'Jumlah (RM)', width: 1, format: 'money' }, { key: 'status', label: 'Status', width: 0.9 },
      ], rows, totals: { name: 'JUMLAH (tidak termasuk dibatalkan)', total_price: round(valid.reduce((s, r) => s + r.total_price, 0), 2) } });
      model.info.push(['Bilangan baris', rows.length]);
      break;
    }
    case 'pengeluaran': {
      params.push(range.from, range.to);
      let extra = itemFilter(c, params);
      if (c.department) { params.push(c.department); extra += ` AND s.department_name ILIKE $${params.length}`; }
      const { rows } = await query(`SELECT s.issue_no, s.issue_date, s.recipient_name, s.department_name, s.bpsi_no, rq.request_no, i.stock_code, i.name, i.unit,
          si.qty, si.unit_cost, si.total_cost, s.status FROM stock_issue_items si JOIN stock_issues s ON s.id=si.issue_id
        JOIN stock_items i ON i.id=si.item_id LEFT JOIN stock_requests rq ON rq.id=s.request_id
        WHERE s.issue_date BETWEEN $1 AND $2 AND s.status <> 'DRAF' ${extra} ORDER BY s.issue_date, s.id`, params);
      const valid = rows.filter((r) => r.status === 'DISAHKAN');
      model.orientation = 'landscape';
      model.sections.push({ columns: [
        { key: 'issue_date', label: 'Tarikh', width: 0.8, format: 'date' }, { key: 'issue_no', label: 'No. Keluaran', width: 1.1 },
        { key: 'bpsi_no', label: 'No. BPSI', width: 1 }, { key: 'recipient_name', label: 'Penerima', width: 1.4 }, { key: 'department_name', label: 'Unit/Jabatan', width: 1.2 },
        { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 1.8 }, { key: 'unit', label: 'Unit', width: 0.6 },
        { key: 'qty', label: 'Kuantiti', width: 0.7, format: 'qty' }, { key: 'total_cost', label: 'Nilai (RM)', width: 0.9, format: 'money' },
        { key: 'status', label: 'Status', width: 0.9 },
      ], rows, totals: { name: 'JUMLAH (disahkan)', total_cost: round(valid.reduce((s, r) => s + r.total_cost, 0), 2) } });
      break;
    }
    case 'permohonan': {
      params.push(range.from, range.to);
      let extra = '';
      if (c.department) { params.push(c.department); extra += ` AND r.department_name ILIKE $${params.length}`; }
      if (c.itemId || c.itemName || c.categoryId) {
        extra += ` AND EXISTS (SELECT 1 FROM stock_request_items ri JOIN stock_items i ON i.id=ri.item_id WHERE ri.request_id=r.id ${itemFilter(c, params)})`;
      }
      const { rows } = await query(`SELECT r.*, (SELECT string_agg(i.name || ' (' || ri.qty_requested || '/' || COALESCE(ri.qty_approved::text,'-') || ')', '; ')
          FROM stock_request_items ri JOIN stock_items i ON i.id=ri.item_id WHERE ri.request_id=r.id) AS items_text
        FROM stock_requests r WHERE r.status <> 'DRAF' AND r.request_date BETWEEN $1 AND $2 ${extra} ORDER BY r.request_date, r.id`, params);
      const counts = {};
      rows.forEach((r) => { counts[r.status] = (counts[r.status] || 0) + 1; });
      model.orientation = 'landscape';
      model.info = Object.entries(counts).map(([k, v]) => [STATUS_LABEL[k], v]);
      model.sections.push({ columns: [
        { key: 'request_date', label: 'Tarikh', width: 0.8, format: 'date' }, { key: 'request_no', label: 'No. Permohonan', width: 1.1 },
        { key: 'requester_name', label: 'Pemohon', width: 1.5 }, { key: 'department_name', label: 'Unit/Jabatan', width: 1.2 },
        { key: 'items_text', label: 'Stok (dipohon/diluluskan)', width: 3 }, { key: 'purpose', label: 'Tujuan', width: 1.5 },
        { key: 'status_label', label: 'Status', width: 1 },
      ], rows: rows.map((r) => ({ ...r, status_label: STATUS_LABEL[r.status] })) });
      break;
    }
    case 'minimum': {
      const { rows } = await query(`SELECT i.*, c.name AS category_name FROM stock_items i JOIN stock_categories c ON c.id=i.category_id
        WHERE i.deleted_at IS NULL AND i.status='AKTIF' AND (i.current_qty <= 0 OR (i.min_level > 0 AND i.current_qty <= i.min_level)
          OR (i.reorder_level > 0 AND i.current_qty <= i.reorder_level)) ${itemFilter(c, params)} ORDER BY i.current_qty, i.name`, params);
      model.subtitle = `Setakat ${fmtDate(today())}`;
      model.sections.push({ columns: [
        { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 2.4 }, { key: 'unit', label: 'Unit', width: 0.6 },
        { key: 'current_qty', label: 'Baki', width: 0.7, format: 'qty' }, { key: 'min_level', label: 'Paras Min', width: 0.7, format: 'qty' },
        { key: 'reorder_level', label: 'Paras Menokok', width: 0.8, format: 'qty' }, { key: 'max_level', label: 'Paras Maks', width: 0.7, format: 'qty' },
        { key: 'suggest', label: 'Cadangan Pesanan', width: 0.9, format: 'qty' }, { key: 'lvl', label: 'Status', width: 0.9 },
      ], rows: rows.map((r) => ({ ...r,
        suggest: r.max_level > 0 ? Math.max(0, r.max_level - r.current_qty) : null,
        lvl: r.current_qty <= 0 ? 'HABIS' : r.min_level > 0 && r.current_qty <= r.min_level ? 'MINIMUM' : 'MENOKOK' })) });
      model.notes.push('Cadangan pesanan = Paras maksimum - Baki semasa.');
      break;
    }
    case 'tidak_aktif': {
      params.push(range.from, range.to);
      const { rows } = await query(`SELECT i.*, c.name AS category_name,
          (SELECT max(txn_date) FROM stock_transactions t WHERE t.item_id=i.id) AS last_txn,
          (SELECT count(*) FROM stock_transactions t WHERE t.item_id=i.id AND t.txn_date BETWEEN $1 AND $2 AND t.txn_type IN ('KELUARAN','TERIMAAN'))::int AS moves
        FROM stock_items i JOIN stock_categories c ON c.id=i.category_id WHERE i.deleted_at IS NULL ${itemFilter(c, params)} ORDER BY i.name`, params);
      const list = rows.filter((r) => r.status !== 'AKTIF' || r.moves === 0)
        .map((r) => ({ ...r, reason: r.status !== 'AKTIF' ? 'Status Tidak Aktif' : 'Tiada pergerakan dalam tempoh' }));
      model.sections.push({ columns: [
        { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 2.4 }, { key: 'category_name', label: 'Kategori', width: 1.2 },
        { key: 'current_qty', label: 'Baki', width: 0.7, format: 'qty' }, { key: 'current_value', label: 'Nilai (RM)', width: 0.9, format: 'money' },
        { key: 'last_txn', label: 'Transaksi Terakhir', width: 0.9, format: 'date' }, { key: 'reason', label: 'Sebab', width: 1.5 },
      ], rows: list });
      break;
    }
    case 'pergerakan':
    case 'suku': {
      let r2 = range;
      if (type === 'suku' && !q.quarter) r2 = { ...quarterRange(range.year, Math.floor((parseInt(today().slice(5, 7), 10) - 1) / 3) + 1) };
      if (type === 'suku') model.subtitle = r2.label || `${fmtDate(r2.from)} hingga ${fmtDate(r2.to)}`;
      const rows = filterByName(await positionByItem({ from: r2.from, to: r2.to, categoryId: c.categoryId, itemId: c.itemId }), c);
      model.orientation = 'landscape';
      const sum = (k) => round(rows.reduce((s, r) => s + r[k], 0), 2);
      model.sections.push({ columns: [
        { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 2.2 }, { key: 'unit', label: 'Unit', width: 0.6 },
        { key: 'bf_qty', label: 'Baki Awal', width: 0.7, format: 'qty' }, { key: 'bf_value', label: 'Nilai Awal (RM)', width: 0.9, format: 'money' },
        { key: 'in_qty', label: 'Terima', width: 0.7, format: 'qty' }, { key: 'in_value', label: 'Nilai Terima (RM)', width: 0.9, format: 'money' },
        { key: 'out_qty', label: 'Keluar', width: 0.7, format: 'qty' }, { key: 'out_value', label: 'Nilai Keluar (RM)', width: 0.9, format: 'money' },
        { key: 'adj_qty', label: 'Pelarasan', width: 0.7, format: 'qty' },
        { key: 'close_qty', label: 'Baki Akhir', width: 0.7, format: 'qty' }, { key: 'close_value', label: 'Nilai Akhir (RM)', width: 0.9, format: 'money' },
      ], rows, totals: { name: 'JUMLAH', bf_value: sum('bf_value'), in_value: sum('in_value'), out_value: sum('out_value'), close_value: sum('close_value') } });
      model.notes.push('Baki akhir = Baki awal + Terima - Keluar ± Pelarasan.');
      break;
    }
    case 'tahunan': {
      const rows = filterByName(await yearlyPosition(range.year, { categoryId: c.categoryId, itemId: c.itemId }), c);
      model.subtitle = `Tahun ${range.year}`;
      model.orientation = 'landscape';
      const qt = [1, 2, 3, 4].map((n) => ({
        q: `Suku ${n}`,
        in_value: round(rows.reduce((s, r) => s + r.quarters[n - 1].in_value, 0), 2),
        out_value: round(rows.reduce((s, r) => s + r.quarters[n - 1].out_value, 0), 2),
        close_value: round(rows.reduce((s, r) => s + r.quarters[n - 1].close_value, 0), 2),
      }));
      model.sections.push({ title: 'Ringkasan Suku Tahunan', columns: [
        { key: 'q', label: 'Suku', width: 1 }, { key: 'in_value', label: 'Nilai Terima (RM)', width: 1.2, format: 'money' },
        { key: 'out_value', label: 'Nilai Keluar (RM)', width: 1.2, format: 'money' }, { key: 'close_value', label: 'Nilai Baki Akhir Suku (RM)', width: 1.4, format: 'money' },
      ], rows: qt });
      const sum = (k) => round(rows.reduce((s, r) => s + r[k], 0), 2);
      model.sections.push({ title: 'Kedudukan Mengikut Stok', columns: [
        { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 2.2 },
        { key: 'bf_qty', label: 'Baki B/H', width: 0.7, format: 'qty' }, { key: 'bf_value', label: 'Nilai B/H (RM)', width: 0.9, format: 'money' },
        { key: 'in_qty', label: 'Terima', width: 0.7, format: 'qty' }, { key: 'in_value', label: 'Nilai Terima (RM)', width: 0.9, format: 'money' },
        { key: 'out_qty', label: 'Keluar', width: 0.7, format: 'qty' }, { key: 'out_value', label: 'Nilai Keluar (RM)', width: 0.9, format: 'money' },
        { key: 'adj_qty', label: 'Pelarasan', width: 0.7, format: 'qty' }, { key: 'close_qty', label: 'Baki Akhir', width: 0.7, format: 'qty' },
        { key: 'close_value', label: 'Nilai Akhir (RM)', width: 0.9, format: 'money' }, { key: 'turnover', label: 'Kadar Pusingan', width: 0.7, format: 'number' },
      ], rows, totals: { name: 'JUMLAH', bf_value: sum('bf_value'), in_value: sum('in_value'), out_value: sum('out_value'), close_value: sum('close_value') } });
      model.signatures.push(sig('Disahkan oleh', b.settings.approver_name, b.settings.approver_position));
      break;
    }
    case 'sejarah': {
      params.push(range.from, range.to);
      // Baki selepas transaksi dikira mengikut tarikh (per stok), termasuk transaksi sebelum julat.
      const { rows } = await query(`SELECT t.*, i.stock_code, i.name, i.unit, u.full_name AS user_name FROM (
          SELECT st.*, SUM(st.direction*st.qty) OVER (PARTITION BY st.item_id ORDER BY st.txn_date, st.id) AS run_qty
          FROM stock_transactions st WHERE st.txn_date <= $2) t
        JOIN stock_items i ON i.id=t.item_id LEFT JOIN users u ON u.id=t.created_by
        WHERE t.txn_date BETWEEN $1 AND $2 ${itemFilter(c, params)} ORDER BY t.txn_date, t.id LIMIT 5000`, params);
      model.orientation = 'landscape';
      model.sections.push({ columns: [
        { key: 'txn_date', label: 'Tarikh', width: 0.8, format: 'date' }, { key: 'ref_no', label: 'No. Rujukan', width: 1.1 },
        { key: 'txn_type', label: 'Jenis', width: 1.1 }, { key: 'stock_code', label: 'Kod Stok', width: 1 }, { key: 'name', label: 'Nama Stok', width: 1.8 },
        { key: 'qty_signed', label: 'Kuantiti', width: 0.7, format: 'qty' }, { key: 'total_value', label: 'Nilai (RM)', width: 0.9, format: 'money' },
        { key: 'balance_qty', label: 'Baki', width: 0.7, format: 'qty' }, { key: 'party', label: 'Pihak', width: 1.3 },
        { key: 'user_name', label: 'Pengguna', width: 1.1 }, { key: 'created_at', label: 'Direkod', width: 1, format: 'datetime' },
      ], rows: rows.map((r) => ({ ...r, balance_qty: r.run_qty, qty_signed: r.direction * r.qty })) });
      break;
    }
    default: throw bad('Jenis laporan tidak sah');
  }
  const filterInfo = [];
  if (c.categoryId) {
    const cat = (await query('SELECT name FROM stock_categories WHERE id=$1', [c.categoryId])).rows[0];
    filterInfo.push(['Kategori', cat ? cat.name : '-']);
  }
  if (q.item_name) filterInfo.push(['Nama stok', q.item_name]);
  if (q.department) filterInfo.push(['Unit/Jabatan', q.department]);
  model.info = [...filterInfo, ...model.info];
  return model;
}

module.exports = { buildReport, REPORTS, resolveRange };

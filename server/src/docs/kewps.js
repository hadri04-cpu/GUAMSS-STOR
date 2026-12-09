/**
 * Pembina model dokumen KEW.PS.
 *
 * PERHATIAN: Susun atur di sini dibina berdasarkan medan yang dinyatakan dalam keperluan sistem dan amalan
 * Tatacara Pengurusan Stor. Format rasmi semasa (Pekeliling Perbendaharaan / KPM) MESTI disahkan oleh
 * pegawai bertanggungjawab sebelum dokumen digunakan untuk urusan rasmi kerajaan.
 */
const path = require('path');
const { query } = require('../db');
const config = require('../config');
const { notFound } = require('../errors');
const { yearlyPosition, positionByItem } = require('../services/ledger');
const { fmtDate, fmtDateTime } = require('./format');
const { round } = require('../validate');

const DISCLAIMER = 'Templat ini dijana oleh sistem. Pastikan format disahkan berdasarkan format rasmi KEW.PS semasa sebelum digunakan untuk urusan rasmi.';

async function base(user) {
  const { rows: [s] } = await query('SELECT * FROM store_settings WHERE id=1');
  return {
    settings: s || {},
    header: {
      ministry: (s && s.ministry_name) || '',
      department: (s && s.department_name) || 'SEKOLAH MENENGAH SAINS GUA MUSANG',
      logoPath: s && s.logo_path ? path.join(config.uploadDir, path.basename(s.logo_path)) : null,
      hasLogo: !!(s && s.logo_path),
    },
    printed_at: fmtDateTime(new Date()),
    printed_by: user ? user.full_name : null,
  };
}

const sig = (label, name, position, date) => ({ label, name: name || '', position: position || '', date: date || '' });

// ---------------- KEW.PS-1 : Borang Terimaan Barang-Barang
async function ps1(receiptId, user) {
  const b = await base(user);
  const { rows: [r] } = await query(`SELECT r.*, s.name AS supplier_name, s.address AS supplier_address, u.full_name AS officer_name, u.position AS officer_position
    FROM stock_receipts r LEFT JOIN suppliers s ON s.id=r.supplier_id LEFT JOIN users u ON u.id=r.store_officer_id WHERE r.id=$1`, [receiptId]);
  if (!r) throw notFound('Rekod penerimaan tidak dijumpai');
  const { rows: items } = await query(`SELECT ri.*, i.name, i.description, i.stock_code, i.unit FROM stock_receipt_items ri
    JOIN stock_items i ON i.id=ri.item_id WHERE ri.receipt_id=$1 ORDER BY ri.id`, [receiptId]);
  const total = items.reduce((s, i) => s + i.total_price, 0);
  return {
    ...b, code: 'KEW.PS-1', title: 'BORANG TERIMAAN BARANG-BARANG', ref_no: r.receipt_no, year: r.receipt_date.slice(0, 4),
    subtitle: r.status === 'DIBATALKAN' ? `*** DIBATALKAN pada ${fmtDate(r.cancelled_at && r.cancelled_at.toISOString())} : ${r.cancel_reason || ''} ***` : null,
    info: [
      ['No. Terimaan', r.receipt_no], ['Tarikh Terima', fmtDate(r.receipt_date)],
      ['Nama Pembekal', r.supplier_name], ['Jenis Terimaan', r.receipt_type],
      ['No. Pesanan Kerajaan / Nota Pesanan', r.order_no], ['Tarikh Pesanan', fmtDate(r.order_date)],
      ['No. Nota Hantaran', r.delivery_no], ['Maklumat Pengangkutan', r.transport_info],
      ['Kategori Stor', b.settings.store_category], ['Catatan', r.notes],
    ],
    sections: [{
      columns: [
        { key: 'bil', label: 'Bil.', width: 0.5, align: 'center' }, { key: 'stock_code', label: 'No. Kod', width: 1.3 },
        { key: 'desc', label: 'Perihal Barang', width: 3.2 }, { key: 'unit', label: 'Unit Pengukuran', width: 1 },
        { key: 'qty', label: 'Kuantiti Diterima', width: 1, format: 'qty' }, { key: 'unit_price', label: 'Harga Seunit (RM)', width: 1.1, format: 'money' },
        { key: 'total_price', label: 'Jumlah Harga (RM)', width: 1.2, format: 'money' }, { key: 'notes', label: 'Catatan', width: 1.3 },
      ],
      rows: items.map((it, i) => ({ ...it, bil: i + 1, desc: it.description ? `${it.name} - ${it.description}` : it.name })),
      totals: { desc: 'JUMLAH', total_price: round(total, 2) },
    }],
    notes: [DISCLAIMER],
    signatures: [
      sig('Diserahkan oleh (Pembekal / Wakil)', '', ''),
      sig('Diterima oleh (Pegawai Stor)', r.officer_name || b.settings.store_officer_name, r.officer_name ? r.officer_position : b.settings.store_officer_position, fmtDate(r.receipt_date)),
      sig('Disahkan oleh (Pegawai Teknikal)', b.settings.technical_officer_name, b.settings.technical_officer_position),
    ],
  };
}

// ---------------- KEW.PS-3 : Kad Daftar Stok
async function ps3(itemId, year, user) {
  const b = await base(user);
  const { rows: [it] } = await query(`SELECT i.*, c.name AS category_name, l.name AS location_name FROM stock_items i
    JOIN stock_categories c ON c.id=i.category_id LEFT JOIN stock_locations l ON l.id=i.location_id WHERE i.id=$1 AND i.deleted_at IS NULL`, [itemId]);
  if (!it) throw notFound('Stok tidak dijumpai');
  const { rows: txns } = await query(`SELECT * FROM stock_transactions WHERE item_id=$1 AND EXTRACT(YEAR FROM txn_date)=$2 ORDER BY txn_date, id`, [itemId, year]);
  // baki bawa hadapan = transaksi sebelum tahun ini
  const { rows: [bf] } = await query(`SELECT COALESCE(SUM(direction*qty),0) AS qty, COALESCE(SUM(direction*total_value),0) AS value
    FROM stock_transactions WHERE item_id=$1 AND txn_date < $2::date`, [itemId, `${year}-01-01`]);
  const TYPE = { BAKI_AWAL: 'Baki Awal', TERIMAAN: 'Terimaan', KELUARAN: 'Keluaran', PELARASAN_TAMBAH: 'Pelarasan (+)',
    PELARASAN_KURANG: 'Pelarasan (-)', BATAL_TERIMAAN: 'Batal Terimaan', BATAL_KELUARAN: 'Batal Keluaran' };
  const rows = [{ date: '', ref: '', party: 'Baki dibawa ke hadapan', bal_qty: bf.qty, bal_value: bf.value, _bold: true }];
  // Baki berjalan dikira mengikut tarikh transaksi (transaksi bertarikh lampau diletakkan pada tempat yang betul).
  let runQty = bf.qty;
  let runValue = bf.value;
  for (const t of txns) {
    const isIn = t.direction === 1;
    runQty = round(runQty + t.direction * t.qty, 3);
    runValue = round(runValue + t.direction * t.total_value, 2);
    rows.push({
      date: t.txn_date, ref: t.ref_no, type: TYPE[t.txn_type] || t.txn_type, party: t.party || t.notes || '',
      in_qty: isIn ? t.qty : null, in_cost: isIn ? t.unit_cost : null, in_value: isIn ? t.total_value : null,
      out_qty: !isIn ? t.qty : null, out_cost: !isIn ? t.unit_cost : null, out_value: !isIn ? t.total_value : null,
      bal_qty: runQty, bal_value: runValue,
    });
  }
  const yp = (await yearlyPosition(year, { itemId }))[0];
  const qRows = yp.quarters.map((q, i) => ({ q: `Suku ${i + 1}`, in_qty: q.in_qty, in_value: q.in_value, out_qty: q.out_qty, out_value: q.out_value, adj_qty: q.adj_qty, close_qty: q.close_qty, close_value: q.close_value }));
  const loc = [it.location_name, it.warehouse && `Gudang ${it.warehouse}`, it.row_no && `Baris ${it.row_no}`, it.rack_no && `Rak ${it.rack_no}`,
    it.level_no && `Tingkat ${it.level_no}`, it.bin_no && `Petak ${it.bin_no}`].filter(Boolean).join(', ');
  return {
    ...b, code: 'KEW.PS-3', title: 'KAD DAFTAR STOK', ref_no: `${it.card_no || it.reg_no}/${year}`, year, orientation: 'landscape',
    info: [
      ['Perihal Stok', it.description ? `${it.name} - ${it.description}` : it.name], ['No. Kad', it.card_no],
      ['No. Kod Stok', it.stock_code], ['No. Pendaftaran', it.reg_no],
      ['Kategori / Kumpulan', [it.category_name, it.stock_group].filter(Boolean).join(' / ')], ['Unit Pengukuran', it.unit],
      ['Lokasi Penyimpanan', loc], ['Jenis Pergerakan', it.movement_type],
      ['Paras Maksimum', it.max_level], ['Paras Menokok', it.reorder_level],
      ['Paras Minimum', it.min_level], ['Status', it.status === 'AKTIF' ? 'Aktif' : 'Tidak Aktif'],
    ],
    sections: [
      {
        title: `Rekod Transaksi Tahun ${year}`,
        columns: [
          { key: 'date', label: 'Tarikh', width: 0.9, format: 'date' }, { key: 'ref', label: 'No. Rujukan', width: 1.1 },
          { key: 'type', label: 'Jenis', width: 0.9 }, { key: 'party', label: 'Terima Daripada / Keluar Kepada', width: 2 },
          { key: 'in_qty', label: 'Terima Kuantiti', width: 0.8, format: 'qty' }, { key: 'in_cost', label: 'Harga Seunit (RM)', width: 0.9, format: 'money' },
          { key: 'in_value', label: 'Jumlah (RM)', width: 0.9, format: 'money' }, { key: 'out_qty', label: 'Keluar Kuantiti', width: 0.8, format: 'qty' },
          { key: 'out_cost', label: 'Kos Seunit (RM)', width: 0.9, format: 'money' }, { key: 'out_value', label: 'Jumlah (RM)', width: 0.9, format: 'money' },
          { key: 'bal_qty', label: 'Baki Kuantiti', width: 0.8, format: 'qty' }, { key: 'bal_value', label: 'Nilai Baki (RM)', width: 1, format: 'money' },
        ],
        rows,
      },
      {
        title: 'Ringkasan Suku Tahunan',
        columns: [
          { key: 'q', label: 'Suku Tahun', width: 1 }, { key: 'in_qty', label: 'Kuantiti Terima', width: 1, format: 'qty' },
          { key: 'in_value', label: 'Nilai Terima (RM)', width: 1.2, format: 'money' }, { key: 'out_qty', label: 'Kuantiti Keluar', width: 1, format: 'qty' },
          { key: 'out_value', label: 'Nilai Keluar (RM)', width: 1.2, format: 'money' }, { key: 'adj_qty', label: 'Pelarasan', width: 0.9, format: 'qty' },
          { key: 'close_qty', label: 'Baki Akhir Suku', width: 1, format: 'qty' }, { key: 'close_value', label: 'Nilai Baki (RM)', width: 1.2, format: 'money' },
        ],
        rows: qRows,
      },
    ],
    notes: [`Baki semasa: ${it.current_qty} ${it.unit}, nilai RM ${Number(it.current_value).toFixed(2)}.`, DISCLAIMER],
    signatures: [sig('Disediakan oleh (Pegawai Stor)', b.settings.store_officer_name, b.settings.store_officer_position)],
  };
}

// ---------------- KEW.PS-4 : Senarai Daftar Stok
async function ps4({ year, categoryId }, user) {
  const b = await base(user);
  const rows = await positionByItem({ from: `${year}-01-01`, to: `${year}-12-31`, categoryId });
  let cat = null;
  if (categoryId) cat = (await query('SELECT name FROM stock_categories WHERE id=$1', [categoryId])).rows[0];
  const total = rows.reduce((s, r) => s + r.close_value, 0);
  return {
    ...b, code: 'KEW.PS-4', title: 'SENARAI DAFTAR STOK', ref_no: `KEW.PS-4/${year}${categoryId ? `/K${categoryId}` : ''}`, year,
    info: [['Kategori Stor', b.settings.store_category], ['Kategori Stok', cat ? cat.name : 'Semua kategori'], ['Bilangan Stok', rows.length], ['Kedudukan Pada', `31/12/${year} (atau tarikh semasa)`]],
    sections: [{
      columns: [
        { key: 'bil', label: 'Bil.', width: 0.5, align: 'center' }, { key: 'card_no', label: 'No. Kad', width: 1.1 },
        { key: 'stock_code', label: 'No. Kod', width: 1.2 }, { key: 'desc', label: 'Perihal Stok', width: 3.2 },
        { key: 'unit', label: 'Unit', width: 0.8 }, { key: 'close_qty', label: 'Baki Kuantiti', width: 0.9, format: 'qty' },
        { key: 'close_value', label: 'Nilai Baki Semasa (RM)', width: 1.2, format: 'money' }, { key: 'status_label', label: 'Status', width: 0.9 },
      ],
      rows: rows.map((r, i) => ({ ...r, bil: i + 1, desc: r.name, status_label: r.status === 'AKTIF' ? 'Aktif' : 'Tidak Aktif' })),
      totals: { desc: 'JUMLAH NILAI', close_value: round(total, 2) },
    }],
    notes: [DISCLAIMER],
    signatures: [sig('Disediakan oleh (Pegawai Stor)', b.settings.store_officer_name, b.settings.store_officer_position),
      sig('Disemak oleh (Pegawai Pelulus)', b.settings.approver_name, b.settings.approver_position)],
  };
}

// ---------------- KEW.PS-8 : Borang Permohonan Stok
async function ps8(requestId, user) {
  const b = await base(user);
  const { rows: [r] } = await query(`SELECT r.*, rv.full_name AS reviewer_name, rv.position AS reviewer_position FROM stock_requests r
    LEFT JOIN users rv ON rv.id=r.reviewed_by WHERE r.id=$1`, [requestId]);
  if (!r) throw notFound('Permohonan tidak dijumpai');
  if (user && !['ADMIN', 'PENYELARAS'].includes(user.role) && r.requester_id !== user.id) throw notFound('Permohonan tidak dijumpai');
  const { rows: items } = await query(`SELECT ri.*, i.name, i.description, i.stock_code, i.unit FROM stock_request_items ri JOIN stock_items i ON i.id=ri.item_id
    WHERE ri.request_id=$1 ORDER BY ri.id`, [requestId]);
  const { rows: issues } = await query(`SELECT issue_no, issue_date, confirmed_by, u.full_name AS officer FROM stock_issues s
    LEFT JOIN users u ON u.id=s.confirmed_by WHERE request_id=$1 AND status='DISAHKAN' ORDER BY s.id`, [requestId]);
  const { STATUS_LABEL } = require('../routes/requests');
  return {
    ...b, code: 'KEW.PS-8', title: 'BORANG PERMOHONAN STOK', subtitle: '(Individu Kepada Stor)', ref_no: r.request_no || `DRAF-${r.id}`,
    year: String(r.request_date).slice(0, 4),
    info: [
      ['No. Permohonan (BPSI)', r.request_no], ['Tarikh Permohonan', fmtDate(r.request_date)],
      ['Nama Pemohon', r.requester_name], ['Jawatan', r.requester_position],
      ['Jabatan / Unit', r.department_name], ['Status', STATUS_LABEL[r.status]],
      ['Tujuan Penggunaan', r.purpose], ['Catatan', r.notes],
      ['No. Pengeluaran', issues.map((i) => i.issue_no).join(', ')], ['Catatan Keputusan', r.decision_notes],
    ],
    sections: [{
      columns: [
        { key: 'bil', label: 'Bil.', width: 0.5, align: 'center' }, { key: 'stock_code', label: 'No. Kod', width: 1.2 },
        { key: 'desc', label: 'Perihal Stok', width: 3 }, { key: 'unit', label: 'Unit', width: 0.8 },
        { key: 'qty_requested', label: 'Kuantiti Dipohon', width: 0.9, format: 'qty' }, { key: 'qty_approved', label: 'Kuantiti Diluluskan', width: 0.9, format: 'qty' },
        { key: 'qty_issued', label: 'Kuantiti Dikeluarkan', width: 0.9, format: 'qty' }, { key: 'qty_received', label: 'Kuantiti Diterima', width: 0.9, format: 'qty' },
        { key: 'notes', label: 'Catatan', width: 1.2 },
      ],
      rows: items.map((it, i) => ({ ...it, bil: i + 1, desc: it.name })),
    }],
    notes: [DISCLAIMER],
    signatures: [
      sig('Pemohon', r.requester_name, r.requester_position, fmtDate(r.request_date)),
      sig('Pegawai Pelulus', r.reviewer_name || b.settings.approver_name, r.reviewer_name ? r.reviewer_position : b.settings.approver_position, r.reviewed_at ? fmtDate(r.reviewed_at.toISOString()) : ''),
      sig('Pegawai Pengeluar (Pegawai Stor)', issues[0] ? issues[0].officer : b.settings.store_officer_name, b.settings.store_officer_position, issues[0] ? fmtDate(issues[0].issue_date) : ''),
      sig('Penerima', r.requester_name, r.requester_position, r.received_confirmed_at ? fmtDate(r.received_confirmed_at.toISOString()) : ''),
    ],
  };
}

// ---------------- KEW.PS-14 : Laporan Kedudukan Semasa Stok
async function ps14({ year, categoryId }, user) {
  const b = await base(user);
  const rows = await yearlyPosition(year, { categoryId });
  const flat = rows.map((r, i) => ({
    bil: i + 1, stock_code: r.stock_code, name: r.name, unit: r.unit, bf_qty: r.bf_qty, bf_value: r.bf_value,
    in1: r.quarters[0].in_qty, in2: r.quarters[1].in_qty, in3: r.quarters[2].in_qty, in4: r.quarters[3].in_qty,
    out1: r.quarters[0].out_qty, out2: r.quarters[1].out_qty, out3: r.quarters[2].out_qty, out4: r.quarters[3].out_qty,
    in_value: r.in_value, out_value: r.out_value, adj_qty: r.adj_qty, close_qty: r.close_qty, close_value: r.close_value, turnover: r.turnover,
  }));
  const sum = (k) => round(flat.reduce((s, r) => s + (r[k] || 0), 0), 2);
  return {
    ...b, code: 'KEW.PS-14', title: 'LAPORAN KEDUDUKAN SEMASA STOK', ref_no: `KEW.PS-14/${year}${categoryId ? `/K${categoryId}` : ''}`, year,
    orientation: 'landscape',
    info: [['Kategori Stor', b.settings.store_category], ['Tahun', year], ['Bilangan Jenis Stok', flat.length],
      ['Jumlah Nilai Stok Akhir (RM)', sum('close_value').toFixed(2)]],
    sections: [{
      fontSize: 6.3,
      columns: [
        { key: 'bil', label: 'Bil', width: 0.4, align: 'center' }, { key: 'stock_code', label: 'No. Kod', width: 0.9 },
        { key: 'name', label: 'Perihal Stok', width: 2 }, { key: 'unit', label: 'Unit', width: 0.6 },
        { key: 'bf_qty', label: 'Baki B/H Kuantiti', width: 0.7, format: 'qty' }, { key: 'bf_value', label: 'Baki B/H Nilai (RM)', width: 0.9, format: 'money' },
        { key: 'in1', label: 'Terima S1', width: 0.55, format: 'qty' }, { key: 'in2', label: 'Terima S2', width: 0.55, format: 'qty' },
        { key: 'in3', label: 'Terima S3', width: 0.55, format: 'qty' }, { key: 'in4', label: 'Terima S4', width: 0.55, format: 'qty' },
        { key: 'out1', label: 'Keluar S1', width: 0.55, format: 'qty' }, { key: 'out2', label: 'Keluar S2', width: 0.55, format: 'qty' },
        { key: 'out3', label: 'Keluar S3', width: 0.55, format: 'qty' }, { key: 'out4', label: 'Keluar S4', width: 0.55, format: 'qty' },
        { key: 'adj_qty', label: 'Pelarasan', width: 0.6, format: 'qty' },
        { key: 'in_value', label: 'Nilai Terima Setahun (RM)', width: 0.9, format: 'money' }, { key: 'out_value', label: 'Nilai Keluar Setahun (RM)', width: 0.9, format: 'money' },
        { key: 'close_qty', label: 'Baki Semasa Kuantiti', width: 0.7, format: 'qty' }, { key: 'close_value', label: 'Nilai Stok Semasa (RM)', width: 0.9, format: 'money' },
        { key: 'turnover', label: 'Kadar Pusingan', width: 0.6, format: 'number' },
      ],
      rows: flat,
      totals: { name: 'JUMLAH', bf_value: sum('bf_value'), in_value: sum('in_value'), out_value: sum('out_value'), close_value: sum('close_value') },
    }],
    notes: ['S1-S4: Suku tahun pertama hingga keempat. B/H: Bawa hadapan. Kadar pusingan = Nilai keluar setahun / purata nilai stok (awal dan akhir tahun).', DISCLAIMER],
    signatures: [sig('Disediakan oleh (Pegawai Stor)', b.settings.store_officer_name, b.settings.store_officer_position),
      sig('Disahkan oleh (Pegawai Pelulus)', b.settings.approver_name, b.settings.approver_position)],
  };
}

module.exports = { ps1, ps3, ps4, ps8, ps14, base, sig, DISCLAIMER };

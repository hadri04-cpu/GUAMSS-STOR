const express = require('express');
const { query, tx } = require('../db');
const { requireAuth, requireRole, isStaff } = require('../middleware/auth');
const { str, num, int, today, round } = require('../validate');
const { bad, notFound, conflict, forbidden } = require('../errors');
const { audit } = require('../services/audit');
const { nextNumber } = require('../services/numbering');
const { notifyUsers, notifyRoles } = require('../services/notify');
const { createIssue, parseHeader } = require('./issues');

const router = express.Router();
router.use(requireAuth);

const STATUS_LABEL = {
  DRAF: 'Draf', DIHANTAR: 'Dihantar', DALAM_SEMAKAN: 'Dalam Semakan', DILULUSKAN: 'Diluluskan',
  DILULUSKAN_SEBAHAGIAN: 'Diluluskan Sebahagian', DITOLAK: 'Ditolak', MENUNGGU_PENGELUARAN: 'Menunggu Pengeluaran',
  DIKELUARKAN: 'Dikeluarkan (Menunggu Pengesahan Penerimaan)', SELESAI: 'Selesai', DIBATALKAN: 'Dibatalkan',
};

router.get('/', async (req, res) => {
  const staff = isStaff(req.user);
  const params = [];
  let sql = `SELECT r.*, (SELECT count(*) FROM stock_request_items WHERE request_id=r.id)::int AS item_count
    FROM stock_requests r WHERE 1=1`;
  if (!staff || req.query.mine === '1') { params.push(req.user.id); sql += ` AND r.requester_id=$${params.length}`; }
  if (staff && req.query.mine !== '1') sql += ` AND r.status <> 'DRAF'`;
  if (req.query.status) { params.push(String(req.query.status).split(',')); sql += ` AND r.status = ANY($${params.length})`; }
  if (req.query.from) { params.push(req.query.from); sql += ` AND r.request_date >= $${params.length}`; }
  if (req.query.to) { params.push(req.query.to); sql += ` AND r.request_date <= $${params.length}`; }
  if (req.query.q) {
    params.push(`%${req.query.q}%`);
    sql += ` AND (r.request_no ILIKE $${params.length} OR r.requester_name ILIKE $${params.length} OR r.department_name ILIKE $${params.length})`;
  }
  sql += ' ORDER BY COALESCE(r.submitted_at, r.created_at) DESC LIMIT 500';
  res.json((await query(sql, params)).rows);
});

async function loadRequest(id, user) {
  const { rows: [r] } = await query(`SELECT r.*, rv.full_name AS reviewed_by_name, rv.position AS reviewed_by_position
    FROM stock_requests r LEFT JOIN users rv ON rv.id=r.reviewed_by WHERE r.id=$1`, [id]);
  if (!r) throw notFound('Permohonan tidak dijumpai');
  if (!isStaff(user) && r.requester_id !== user.id) throw forbidden();
  if (isStaff(user) && r.status === 'DRAF' && r.requester_id !== user.id) throw notFound('Permohonan tidak dijumpai');
  r.items = (await query(`SELECT ri.*, i.name, i.stock_code, i.unit, i.reg_no, i.current_qty, i.status AS item_status
    FROM stock_request_items ri JOIN stock_items i ON i.id=ri.item_id WHERE ri.request_id=$1 ORDER BY ri.id`, [id])).rows;
  if (!isStaff(user)) r.items.forEach((i) => { delete i.current_qty; });
  r.approvals = (await query(`SELECT a.*, u.full_name AS approver_name FROM stock_approvals a JOIN users u ON u.id=a.approver_id
    WHERE a.request_id=$1 ORDER BY a.id`, [id])).rows;
  r.issues = (await query(`SELECT id, issue_no, issue_date, status, total_value, received_confirmed_at FROM stock_issues
    WHERE request_id=$1 ORDER BY id`, [id])).rows;
  r.status_label = STATUS_LABEL[r.status];
  return r;
}

/** Status kelulusan terakhir (Diluluskan / Diluluskan Sebahagian). */
async function approvalStatus(c, requestId) {
  const { rows: [last] } = await c.query(`SELECT action FROM stock_approvals WHERE request_id=$1 AND action IN ('LULUS','LULUS_SEBAHAGIAN') ORDER BY id DESC LIMIT 1`, [requestId]);
  return last && last.action === 'LULUS_SEBAHAGIAN' ? 'DILULUSKAN_SEBAHAGIAN' : 'DILULUSKAN';
}

router.get('/:id', async (req, res) => {
  res.json(await loadRequest(int(req.params.id, 'ID', { required: true }), req.user));
});

async function validateLines(c, items) {
  if (!Array.isArray(items) || !items.length) throw bad('Sila pilih sekurang-kurangnya satu stok');
  if (items.length > 50) throw bad('Maksimum 50 jenis stok setiap permohonan');
  const lines = items.map((it, i) => ({
    item_id: int(it.item_id, `Stok baris ${i + 1}`, { required: true }),
    qty_requested: num(it.qty_requested ?? it.qty, `Kuantiti dipohon baris ${i + 1}`, { required: true, positive: true }),
    purpose: str(it.purpose, 'Tujuan', { max: 500 }),
    notes: str(it.notes, 'Catatan', { max: 500 }),
  }));
  if (new Set(lines.map((l) => l.item_id)).size !== lines.length) throw bad('Stok yang sama tidak boleh diulang dalam satu permohonan');
  for (const l of lines) {
    const { rows: [it] } = await c.query('SELECT name, status, is_requestable FROM stock_items WHERE id=$1 AND deleted_at IS NULL', [l.item_id]);
    if (!it || it.status !== 'AKTIF' || !it.is_requestable) throw bad(`Stok ID ${l.item_id} tidak boleh dipohon`);
  }
  return lines;
}

async function submit(c, req, request) {
  const no = await nextNumber(c, 'PS', parseInt(today().slice(0, 4), 10));
  const { rows: [r] } = await c.query(
    `UPDATE stock_requests SET status='DIHANTAR', request_no=COALESCE(request_no,$2), submitted_at=now(), request_date=$3,
     updated_at=now(), version=version+1 WHERE id=$1 RETURNING *`, [request.id, no, today()]);
  await notifyRoles(c, ['PENYELARAS'], {
    type: 'PERMOHONAN_BAHARU', title: `Permohonan stok baharu ${r.request_no}`,
    message: `Daripada ${r.requester_name}${r.department_name ? ` (${r.department_name})` : ''}.`, link: `/permohonan/${r.id}`,
  });
  await audit(c, req, { action: 'HANTAR_PERMOHONAN', entity: 'stock_requests', entityId: r.id, refNo: r.request_no, after: { status: 'DIHANTAR' } });
  return r;
}

// Buat permohonan (draf atau terus hantar)
router.post('/', async (req, res) => {
  const b = req.body;
  const purpose = str(b.purpose, 'Tujuan penggunaan', { required: !!b.submit, max: 1000 });
  const notes = str(b.notes, 'Catatan', { max: 1000 });
  const r = await tx(async (c) => {
    const lines = await validateLines(c, b.items);
    const u = req.user;
    const { rows: [rq] } = await c.query(
      `INSERT INTO stock_requests(requester_id, requester_name, requester_position, department_id, department_name, purpose, notes)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [u.id, u.full_name, u.position, u.department_id, str(b.department_name, 'Unit', { max: 150 }) || u.department_name, purpose, notes]);
    for (const l of lines) {
      await c.query(`INSERT INTO stock_request_items(request_id, item_id, qty_requested, purpose, notes) VALUES ($1,$2,$3,$4,$5)`,
        [rq.id, l.item_id, l.qty_requested, l.purpose, l.notes]);
    }
    await audit(c, req, { action: 'CIPTA_PERMOHONAN', entity: 'stock_requests', entityId: rq.id, after: { ...rq, items: lines } });
    return b.submit ? submit(c, req, rq) : rq;
  });
  res.status(201).json({ id: r.id, request_no: r.request_no, status: r.status });
});

// Kemaskini draf
router.put('/:id', async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const b = req.body;
  await tx(async (c) => {
    const { rows: [rq] } = await c.query('SELECT * FROM stock_requests WHERE id=$1 FOR UPDATE', [id]);
    if (!rq || rq.requester_id !== req.user.id) throw notFound('Permohonan tidak dijumpai');
    if (rq.status !== 'DRAF') throw conflict('Hanya permohonan berstatus Draf boleh dikemas kini');
    const lines = await validateLines(c, b.items);
    await c.query(`UPDATE stock_requests SET purpose=$2, notes=$3, department_name=COALESCE($4, department_name), updated_at=now(), version=version+1 WHERE id=$1`,
      [id, str(b.purpose, 'Tujuan penggunaan', { max: 1000 }), str(b.notes, 'Catatan', { max: 1000 }), str(b.department_name, 'Unit', { max: 150 })]);
    await c.query('DELETE FROM stock_request_items WHERE request_id=$1', [id]);
    for (const l of lines) {
      await c.query(`INSERT INTO stock_request_items(request_id, item_id, qty_requested, purpose, notes) VALUES ($1,$2,$3,$4,$5)`,
        [id, l.item_id, l.qty_requested, l.purpose, l.notes]);
    }
    await audit(c, req, { action: 'KEMASKINI_PERMOHONAN', entity: 'stock_requests', entityId: id, before: rq, after: { items: lines } });
  });
  res.json({ ok: true });
});

router.post('/:id/submit', async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const r = await tx(async (c) => {
    const { rows: [rq] } = await c.query('SELECT * FROM stock_requests WHERE id=$1 FOR UPDATE', [id]);
    if (!rq || rq.requester_id !== req.user.id) throw notFound('Permohonan tidak dijumpai');
    if (rq.status !== 'DRAF') throw conflict('Permohonan ini telah dihantar');
    if (!rq.purpose) throw bad('Tujuan penggunaan wajib diisi sebelum dihantar');
    return submit(c, req, rq);
  });
  res.json({ ok: true, request_no: r.request_no });
});

router.post('/:id/cancel', async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const reason = str(req.body.reason, 'Sebab', { max: 500 });
  await tx(async (c) => {
    const { rows: [rq] } = await c.query('SELECT * FROM stock_requests WHERE id=$1 FOR UPDATE', [id]);
    if (!rq) throw notFound('Permohonan tidak dijumpai');
    const owner = rq.requester_id === req.user.id;
    const coordinator = req.user.role === 'PENYELARAS';
    if (!owner && !coordinator) throw forbidden();
    const ownerAllowed = ['DRAF', 'DIHANTAR'];
    const coordAllowed = ['DIHANTAR', 'DALAM_SEMAKAN', 'DILULUSKAN', 'DILULUSKAN_SEBAHAGIAN'];
    if (!(owner && ownerAllowed.includes(rq.status)) && !(coordinator && coordAllowed.includes(rq.status))) {
      throw conflict(`Permohonan berstatus ${STATUS_LABEL[rq.status]} tidak boleh dibatalkan`);
    }
    const open = await c.query(`SELECT 1 FROM stock_issues WHERE request_id=$1 AND (status='DRAF' OR (status='DISAHKAN' AND received_confirmed_at IS NULL))`, [id]);
    if (open.rowCount) throw conflict('Terdapat pengeluaran bagi permohonan ini. Batalkan pengeluaran terlebih dahulu.');
    // Sebahagian stok telah dikeluarkan & diterima: baki kelulusan ditutup dan permohonan diselesaikan (bukan dibatalkan).
    const delivered = (await c.query(`SELECT 1 FROM stock_issues WHERE request_id=$1 AND status='DISAHKAN'`, [id])).rowCount > 0;
    const next = delivered ? 'SELESAI' : 'DIBATALKAN';
    await c.query(`UPDATE stock_requests SET status=$3, decision_notes=COALESCE($2, decision_notes), updated_at=now(), version=version+1 WHERE id=$1`, [id, reason, next]);
    await c.query(`INSERT INTO stock_approvals(request_id, approver_id, action, notes) VALUES ($1,$2,$3,$4)`, [id, req.user.id, delivered ? 'TUTUP_BAKI' : 'BATAL', reason]);
    if (!owner) {
      await notifyUsers(c, [rq.requester_id], { type: 'PERMOHONAN_DIBATALKAN',
        title: delivered ? `Baki permohonan ${rq.request_no} ditutup` : `Permohonan ${rq.request_no} dibatalkan`, message: reason, link: `/permohonan/${id}` });
    }
    await audit(c, req, { action: delivered ? 'TUTUP_BAKI_PERMOHONAN' : 'BATAL_PERMOHONAN', entity: 'stock_requests', entityId: id, refNo: rq.request_no, before: { status: rq.status }, after: { status: next, reason } });
  });
  res.json({ ok: true });
});

// Penyelaras: mula semakan
router.post('/:id/review', requireRole('PENYELARAS'), async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  await tx(async (c) => {
    const { rows: [rq] } = await c.query('SELECT * FROM stock_requests WHERE id=$1 FOR UPDATE', [id]);
    if (!rq) throw notFound('Permohonan tidak dijumpai');
    if (rq.status !== 'DIHANTAR') throw conflict(`Permohonan berstatus ${STATUS_LABEL[rq.status]}`);
    await c.query(`UPDATE stock_requests SET status='DALAM_SEMAKAN', reviewed_by=$2, updated_at=now(), version=version+1 WHERE id=$1`, [id, req.user.id]);
    await c.query(`INSERT INTO stock_approvals(request_id, approver_id, action) VALUES ($1,$2,'SEMAK')`, [id, req.user.id]);
    await audit(c, req, { action: 'SEMAK_PERMOHONAN', entity: 'stock_requests', entityId: id, refNo: rq.request_no, before: { status: rq.status }, after: { status: 'DALAM_SEMAKAN' } });
  });
  res.json({ ok: true });
});

/**
 * Penyelaras: keputusan.
 * body: { decision: 'LULUS'|'TOLAK', notes, items: [{ id (request_item_id), qty_approved }], version }
 */
router.post('/:id/decide', requireRole('PENYELARAS'), async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const decision = req.body.decision;
  if (!['LULUS', 'TOLAK'].includes(decision)) throw bad('Keputusan tidak sah');
  const notes = str(req.body.notes, 'Catatan keputusan', { required: decision === 'TOLAK', max: 1000 });
  const result = await tx(async (c) => {
    const { rows: [rq] } = await c.query('SELECT * FROM stock_requests WHERE id=$1 FOR UPDATE', [id]);
    if (!rq) throw notFound('Permohonan tidak dijumpai');
    if (!['DIHANTAR', 'DALAM_SEMAKAN'].includes(rq.status)) throw conflict(`Keputusan telah dibuat (status: ${STATUS_LABEL[rq.status]})`);
    const expected = int(req.body.version, 'Versi');
    if (expected && expected !== rq.version) throw conflict('Permohonan ini telah dikemas kini oleh pengguna lain. Sila muat semula.');
    const { rows: lines } = await c.query(`SELECT ri.*, i.name, i.current_qty, i.unit FROM stock_request_items ri JOIN stock_items i ON i.id=ri.item_id
      WHERE ri.request_id=$1 ORDER BY ri.id`, [id]);
    let status;
    const snapshot = [];
    if (decision === 'TOLAK') {
      await c.query('UPDATE stock_request_items SET qty_approved=0 WHERE request_id=$1', [id]);
      status = 'DITOLAK';
    } else {
      const input = new Map((req.body.items || []).map((x) => [Number(x.id), x.qty_approved]));
      let partial = false;
      let anyApproved = false;
      for (const l of lines) {
        const raw = input.has(l.id) ? input.get(l.id) : l.qty_requested;
        const q = num(raw, `Kuantiti diluluskan (${l.name})`, { required: true, min: 0 });
        if (q > l.qty_requested) throw bad(`Kuantiti diluluskan bagi "${l.name}" melebihi kuantiti dipohon (${l.qty_requested})`);
        if (q > l.current_qty) throw conflict(`Baki "${l.name}" tidak mencukupi untuk diluluskan. Baki semasa: ${l.current_qty} ${l.unit}.`);
        if (q < l.qty_requested) partial = true;
        if (q > 0) anyApproved = true;
        await c.query('UPDATE stock_request_items SET qty_approved=$2 WHERE id=$1', [l.id, q]);
        snapshot.push({ request_item_id: l.id, item_id: l.item_id, name: l.name, qty_requested: l.qty_requested, qty_approved: q });
      }
      if (!anyApproved) throw bad('Sekurang-kurangnya satu stok perlu diluluskan. Gunakan "Tolak" jika permohonan tidak diluluskan.');
      status = partial ? 'DILULUSKAN_SEBAHAGIAN' : 'DILULUSKAN';
    }
    await c.query(`UPDATE stock_requests SET status=$2, reviewed_by=$3, reviewed_at=now(), decision_notes=$4, updated_at=now(), version=version+1 WHERE id=$1`,
      [id, status, req.user.id, notes]);
    const action = status === 'DITOLAK' ? 'TOLAK' : status === 'DILULUSKAN' ? 'LULUS' : 'LULUS_SEBAHAGIAN';
    await c.query(`INSERT INTO stock_approvals(request_id, approver_id, action, notes, snapshot) VALUES ($1,$2,$3,$4,$5)`,
      [id, req.user.id, action, notes, JSON.stringify(snapshot)]);
    await notifyUsers(c, [rq.requester_id], {
      type: status === 'DITOLAK' ? 'PERMOHONAN_DITOLAK' : 'PERMOHONAN_DILULUSKAN',
      title: `Permohonan ${rq.request_no} ${STATUS_LABEL[status].toLowerCase()}`,
      message: notes || (status === 'DITOLAK' ? 'Permohonan anda ditolak.' : 'Stok akan dikeluarkan oleh Penyelaras Stor.'),
      link: `/permohonan/${id}`,
    });
    await audit(c, req, { action: `KEPUTUSAN_${action}`, entity: 'stock_requests', entityId: id, refNo: rq.request_no,
      before: { status: rq.status }, after: { status, notes, items: snapshot, self_approval: rq.requester_id === req.user.id } });
    return status;
  });
  res.json({ ok: true, status: result });
});

/**
 * Penyelaras: proses pengeluaran bagi permohonan diluluskan.
 * body: { issue_date, recipient_name, notes, draft (bool), items: [{ request_item_id, qty }], idempotency_key }
 * Jika items tidak diberi, keluarkan baki kuantiti diluluskan yang belum dikeluarkan.
 */
router.post('/:id/issue', requireRole('PENYELARAS'), async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const header = parseHeader(req.body, req);
  if (header.idempotency_key) {
    const ex = await query('SELECT id, issue_no FROM stock_issues WHERE idempotency_key=$1', [header.idempotency_key]);
    if (ex.rowCount) return res.json({ ...ex.rows[0], duplicate: true });
  }
  const issue = await tx(async (c) => {
    const { rows: [rq] } = await c.query('SELECT * FROM stock_requests WHERE id=$1 FOR UPDATE', [id]);
    if (!rq) throw notFound('Permohonan tidak dijumpai');
    if (!['DILULUSKAN', 'DILULUSKAN_SEBAHAGIAN'].includes(rq.status)) {
      throw conflict(`Pengeluaran hanya boleh dibuat bagi permohonan yang diluluskan (status semasa: ${STATUS_LABEL[rq.status]})`);
    }
    const { rows: ris } = await c.query('SELECT * FROM stock_request_items WHERE request_id=$1 ORDER BY id', [id]);
    const input = Array.isArray(req.body.items) ? new Map(req.body.items.map((x) => [Number(x.request_item_id), x.qty])) : null;
    const lines = [];
    for (const ri of ris) {
      const remaining = round((ri.qty_approved || 0) - ri.qty_issued, 3);
      const q = input ? num(input.get(ri.id) ?? 0, 'Kuantiti dikeluarkan', { min: 0 }) : remaining;
      if (q > remaining + 1e-9) throw bad(`Kuantiti dikeluarkan melebihi baki diluluskan (${remaining})`);
      if (q > 0) lines.push({ item_id: ri.item_id, request_item_id: ri.id, qty: q });
    }
    if (!lines.length) throw bad('Tiada kuantiti untuk dikeluarkan');
    const h = {
      ...header,
      bpsi_no: header.bpsi_no || rq.request_no,
      requester_name: rq.requester_name, requester_position: rq.requester_position,
      department_name: header.department_name || rq.department_name,
      recipient_name: header.recipient_name || rq.requester_name,
    };
    const created = await createIssue(c, req, { header: h, lines, request: rq, confirm: req.body.draft !== true });
    if (req.body.draft === true) {
      await c.query(`UPDATE stock_requests SET status='MENUNGGU_PENGELUARAN', updated_at=now(), version=version+1 WHERE id=$1`, [id]);
    }
    return created;
  });
  res.status(201).json({ id: issue.id, issue_no: issue.issue_no });
});

/** Pemohon mengesahkan penerimaan stok. body: { items: [{ request_item_id, qty_received }], notes } */
router.post('/:id/confirm-receipt', async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  await tx(async (c) => {
    const { rows: [rq] } = await c.query('SELECT * FROM stock_requests WHERE id=$1 FOR UPDATE', [id]);
    if (!rq || rq.requester_id !== req.user.id) throw notFound('Permohonan tidak dijumpai');
    if (rq.status !== 'DIKELUARKAN') throw conflict('Penerimaan hanya boleh disahkan selepas stok dikeluarkan');
    const input = new Map((req.body.items || []).map((x) => [Number(x.request_item_id), x.qty_received]));
    const { rows: ris } = await c.query('SELECT * FROM stock_request_items WHERE request_id=$1', [id]);
    for (const ri of ris) {
      const q = input.has(ri.id) ? num(input.get(ri.id), 'Kuantiti diterima', { min: 0 }) : ri.qty_issued;
      if (q > ri.qty_issued) throw bad('Kuantiti diterima tidak boleh melebihi kuantiti dikeluarkan');
      await c.query('UPDATE stock_request_items SET qty_received=$2 WHERE id=$1', [ri.id, q]);
    }
    // Jika masih ada kuantiti diluluskan yang belum dikeluarkan (pengeluaran separa), permohonan kembali ke status
    // kelulusan supaya Penyelaras boleh mengeluarkan baki kemudian; jika tidak, permohonan selesai.
    const outstanding = ris.some((ri) => round((ri.qty_approved || 0) - ri.qty_issued, 3) > 0);
    const next = outstanding ? await approvalStatus(c, id) : 'SELESAI';
    await c.query(`UPDATE stock_requests SET status=$3, received_confirmed_at=now(), notes=COALESCE($2, notes), updated_at=now(), version=version+1 WHERE id=$1`,
      [id, str(req.body.notes, 'Catatan', { max: 1000 }), next]);
    await c.query(`UPDATE stock_issues SET received_confirmed_at=now(), received_confirmed_by=$2 WHERE request_id=$1 AND status='DISAHKAN' AND received_confirmed_at IS NULL`, [id, req.user.id]);
    await notifyRoles(c, ['PENYELARAS'], { type: 'PENERIMAAN_DISAHKAN', title: `Penerimaan disahkan: ${rq.request_no}`,
      message: `${rq.requester_name} telah mengesahkan penerimaan stok.${outstanding ? ' Masih ada baki kuantiti diluluskan yang belum dikeluarkan.' : ''}`, link: `/permohonan/${id}` });
    await audit(c, req, { action: 'SAHKAN_PENERIMAAN_PEMOHON', entity: 'stock_requests', entityId: id, refNo: rq.request_no, before: { status: rq.status }, after: { status: next } });
  });
  res.json({ ok: true });
});

module.exports = router;
module.exports.STATUS_LABEL = STATUS_LABEL;

const express = require('express');
const { query, tx } = require('../db');
const { requireRole, requireAuth } = require('../middleware/auth');
const { str, num, int, date, today, round } = require('../validate');
const { bad, notFound, conflict, forbidden } = require('../errors');
const { audit } = require('../services/audit');
const { nextNumber } = require('../services/numbering');
const { lockItems, postIn, postOut, getSettings } = require('../services/stock');
const { notifyUsers } = require('../services/notify');

const router = express.Router();
router.use(requireAuth);
const reader = requireRole('ADMIN', 'PENYELARAS');
const writer = requireRole('PENYELARAS');

const SELECT = `SELECT s.*, u.full_name AS store_officer_name, rq.request_no, rq.requester_id
  FROM stock_issues s LEFT JOIN users u ON u.id=s.store_officer_id LEFT JOIN stock_requests rq ON rq.id=s.request_id`;

router.get('/', reader, async (req, res) => {
  const params = [];
  let sql = `${SELECT} WHERE 1=1`;
  if (req.query.from) { params.push(req.query.from); sql += ` AND s.issue_date >= $${params.length}`; }
  if (req.query.to) { params.push(req.query.to); sql += ` AND s.issue_date <= $${params.length}`; }
  if (req.query.status) { params.push(req.query.status); sql += ` AND s.status=$${params.length}`; }
  if (req.query.q) {
    params.push(`%${req.query.q}%`);
    sql += ` AND (s.issue_no ILIKE $${params.length} OR s.recipient_name ILIKE $${params.length} OR s.department_name ILIKE $${params.length}
      OR s.bpsi_no ILIKE $${params.length} OR rq.request_no ILIKE $${params.length})`;
  }
  sql += ' ORDER BY s.issue_date DESC, s.id DESC LIMIT 500';
  res.json((await query(sql, params)).rows);
});

async function loadIssue(id) {
  const { rows: [s] } = await query(`${SELECT} WHERE s.id=$1`, [id]);
  if (!s) throw notFound('Rekod pengeluaran tidak dijumpai');
  s.items = (await query(`SELECT si.*, i.name, i.stock_code, i.unit, i.reg_no, i.current_qty FROM stock_issue_items si
    JOIN stock_items i ON i.id=si.item_id WHERE si.issue_id=$1 ORDER BY si.id`, [id])).rows;
  return s;
}

router.get('/:id', async (req, res) => {
  const s = await loadIssue(int(req.params.id, 'ID', { required: true }));
  const staff = ['ADMIN', 'PENYELARAS'].includes(req.user.role);
  if (!staff && s.requester_id !== req.user.id) throw forbidden();
  res.json(s);
});

/** Catat pengeluaran (disahkan terus) atau draf. Digunakan untuk pengeluaran terus dan pengeluaran daripada permohonan. */
async function createIssue(c, req, { header, lines, request, confirm }) {
  const issueNo = await nextNumber(c, 'KL', parseInt(header.issue_date.slice(0, 4), 10));
  let issue;
  try {
    ({ rows: [issue] } = await c.query(
      `INSERT INTO stock_issues(issue_no, issue_date, request_id, bpsi_no, recipient_name, requester_name, requester_position,
         department_name, store_officer_id, notes, status, idempotency_key, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'DRAF',$11,$12) RETURNING *`,
      [issueNo, header.issue_date, request ? request.id : null, header.bpsi_no, header.recipient_name, header.requester_name,
        header.requester_position, header.department_name, header.store_officer_id || req.user.id, header.notes,
        header.idempotency_key, req.user.id]));
  } catch (e) {
    if (e.code === '23505' && String(e.constraint).includes('idempotency')) throw conflict('Pengeluaran ini telah direkodkan (transaksi berganda dihalang)');
    throw e;
  }
  for (const l of lines) {
    await c.query(`INSERT INTO stock_issue_items(issue_id, item_id, request_item_id, qty, notes) VALUES ($1,$2,$3,$4,$5)`,
      [issue.id, l.item_id, l.request_item_id || null, l.qty, l.notes || null]);
  }
  if (confirm) await confirmIssue(c, req, issue.id);
  return issue;
}

/** Sahkan pengeluaran: tolak baki stok (dengan kunci), kemas kini kad stok & permohonan. */
async function confirmIssue(c, req, issueId) {
  const { rows: [issue] } = await c.query('SELECT * FROM stock_issues WHERE id=$1 FOR UPDATE', [issueId]);
  if (!issue) throw notFound('Rekod pengeluaran tidak dijumpai');
  if (issue.status !== 'DRAF') throw conflict(`Pengeluaran ${issue.issue_no} telah ${issue.status === 'DISAHKAN' ? 'disahkan' : 'dibatalkan'}`);
  const { rows: lines } = await c.query('SELECT * FROM stock_issue_items WHERE issue_id=$1 ORDER BY id', [issueId]);
  const locked = await lockItems(c, lines.map((l) => l.item_id));
  const settings = await getSettings(c);
  let total = 0;
  const postDate = issue.issue_date;
  for (const l of lines) {
    const item = locked.get(l.item_id);
    if (item.status !== 'AKTIF') throw conflict(`Stok "${item.name}" tidak aktif`);
    if (l.request_item_id) {
      const { rows: [ri] } = await c.query('SELECT * FROM stock_request_items WHERE id=$1 FOR UPDATE', [l.request_item_id]);
      if (round(ri.qty_issued + l.qty, 3) > (ri.qty_approved || 0) + 1e-9) {
        throw conflict(`Kuantiti dikeluarkan bagi "${item.name}" melebihi kuantiti diluluskan (${ri.qty_approved}, telah dikeluarkan ${ri.qty_issued}).`);
      }
      await c.query('UPDATE stock_request_items SET qty_issued = qty_issued + $2 WHERE id=$1', [ri.id, l.qty]);
    }
    const txn = await postOut(c, item, {
      qty: l.qty, date: postDate, txnType: 'KELUARAN', refType: 'KELUARAN', refId: issue.id, refNo: issue.issue_no,
      party: issue.recipient_name || issue.department_name, notes: l.notes, userId: req.user.id,
    }, settings);
    await c.query('UPDATE stock_issue_items SET unit_cost=$2, total_cost=$3 WHERE id=$1', [l.id, txn.unit_cost, txn.total_value]);
    total += txn.total_value;
  }
  await c.query(`UPDATE stock_issues SET status='DISAHKAN', total_value=$2, confirmed_at=now(), confirmed_by=$3 WHERE id=$1`,
    [issueId, round(total), req.user.id]);
  if (issue.request_id) {
    const { rows: [rq] } = await c.query(`UPDATE stock_requests SET status='DIKELUARKAN', updated_at=now(), version=version+1 WHERE id=$1 RETURNING *`, [issue.request_id]);
    await notifyUsers(c, [rq.requester_id], {
      type: 'PENGELUARAN_SELESAI', title: `Stok bagi permohonan ${rq.request_no} telah dikeluarkan`,
      message: `Sila ambil stok dan sahkan penerimaan dalam sistem (No. pengeluaran ${issue.issue_no}).`, link: `/permohonan/${rq.id}`,
    });
  }
  await audit(c, req, { action: 'SAHKAN_PENGELUARAN', entity: 'stock_issues', entityId: issueId, refNo: issue.issue_no,
    after: { status: 'DISAHKAN', total_value: round(total), lines } });
}

function parseHeader(b, req) {
  return {
    issue_date: date(b.issue_date, 'Tarikh pengeluaran', { notFuture: true }) || today(),
    bpsi_no: str(b.bpsi_no, 'No. BPSI', { max: 60 }),
    recipient_name: str(b.recipient_name, 'Nama penerima', { max: 150 }),
    requester_name: str(b.requester_name, 'Nama pemohon', { max: 150 }),
    requester_position: str(b.requester_position, 'Jawatan pemohon', { max: 150 }),
    department_name: str(b.department_name, 'Unit/Jabatan', { max: 150 }),
    store_officer_id: int(b.store_officer_id, 'Pegawai stor') || req.user.id,
    notes: str(b.notes, 'Catatan', { max: 2000 }),
    idempotency_key: str(b.idempotency_key, 'Kunci', { max: 80 }),
  };
}

// Pengeluaran terus (tanpa permohonan dalam talian)
router.post('/', writer, async (req, res) => {
  const header = parseHeader(req.body, req);
  if (!header.recipient_name) throw bad('Nama penerima wajib diisi');
  const items = req.body.items;
  if (!Array.isArray(items) || !items.length) throw bad('Sila masukkan sekurang-kurangnya satu stok');
  const lines = items.map((it, i) => ({
    item_id: int(it.item_id, `Stok baris ${i + 1}`, { required: true }),
    qty: num(it.qty, `Kuantiti dikeluarkan baris ${i + 1}`, { required: true, positive: true }),
    notes: str(it.notes, 'Catatan', { max: 500 }),
  }));
  if (new Set(lines.map((l) => l.item_id)).size !== lines.length) throw bad('Stok yang sama tidak boleh diulang dalam satu pengeluaran');
  if (header.idempotency_key) {
    const ex = await query('SELECT id, issue_no FROM stock_issues WHERE idempotency_key=$1', [header.idempotency_key]);
    if (ex.rowCount) return res.json({ ...ex.rows[0], duplicate: true });
  }
  const issue = await tx((c) => createIssue(c, req, { header, lines, confirm: req.body.draft !== true }));
  res.status(201).json({ id: issue.id, issue_no: issue.issue_no });
});

router.post('/:id/confirm', writer, async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  await tx((c) => confirmIssue(c, req, id));
  res.json({ ok: true });
});

/** Pembatalan pengeluaran melalui transaksi pelarasan: stok dikembalikan pada kos asal. */
router.post('/:id/cancel', writer, async (req, res) => {
  const id = int(req.params.id, 'ID', { required: true });
  const reason = str(req.body.reason, 'Sebab pembatalan', { required: true, max: 1000 });
  const result = await tx(async (c) => {
    const { rows: [s] } = await c.query('SELECT * FROM stock_issues WHERE id=$1 FOR UPDATE', [id]);
    if (!s) throw notFound('Rekod pengeluaran tidak dijumpai');
    if (s.status === 'DIBATALKAN') throw conflict('Pengeluaran ini telah dibatalkan');
    if (s.received_confirmed_at) throw conflict('Penerimaan telah disahkan oleh pemohon. Gunakan pelarasan stok (pulangan) jika perlu.');
    let adjNo = null;
    if (s.status === 'DISAHKAN') {
      const { rows: lines } = await c.query('SELECT * FROM stock_issue_items WHERE issue_id=$1 ORDER BY id', [id]);
      const locked = await lockItems(c, lines.map((l) => l.item_id));
      const d = today();
      adjNo = await nextNumber(c, 'PL', parseInt(d.slice(0, 4), 10));
      for (const l of lines) {
        await postIn(c, locked.get(l.item_id), {
          qty: l.qty, unitCost: l.unit_cost, totalValue: l.total_cost, date: d, txnType: 'BATAL_KELUARAN', refType: 'PELARASAN',
          refId: s.id, refNo: adjNo, notes: `Pembatalan ${s.issue_no}: ${reason}`, userId: req.user.id, lotSource: 'PEMBATALAN',
        });
        if (l.request_item_id) await c.query('UPDATE stock_request_items SET qty_issued = GREATEST(qty_issued - $2, 0) WHERE id=$1', [l.request_item_id, l.qty]);
      }
      await c.query(`INSERT INTO stock_adjustments(adjustment_no, adjustment_date, adj_type, ref_type, ref_id, reason, created_by)
        VALUES ($1,$2,'PEMBATALAN_KELUARAN','KELUARAN',$3,$4,$5)`, [adjNo, d, s.id, reason, req.user.id]);
    }
    await c.query(`UPDATE stock_issues SET status='DIBATALKAN', cancelled_at=now(), cancelled_by=$2, cancel_reason=$3 WHERE id=$1`, [id, req.user.id, reason]);
    if (s.request_id) {
      // kembalikan permohonan kepada status keputusan asal supaya boleh diproses semula
      const { rows: [last] } = await c.query(`SELECT action FROM stock_approvals WHERE request_id=$1 AND action IN ('LULUS','LULUS_SEBAHAGIAN') ORDER BY id DESC LIMIT 1`, [s.request_id]);
      const back = last && last.action === 'LULUS_SEBAHAGIAN' ? 'DILULUSKAN_SEBAHAGIAN' : 'DILULUSKAN';
      await c.query(`UPDATE stock_requests SET status=$2, updated_at=now(), version=version+1 WHERE id=$1`, [s.request_id, back]);
    }
    await audit(c, req, { action: 'BATAL_PENGELUARAN', entity: 'stock_issues', entityId: id, refNo: s.issue_no,
      before: { status: s.status }, after: { status: 'DIBATALKAN', reason, adjustment_no: adjNo } });
    return { adjustment_no: adjNo };
  });
  res.json({ ok: true, ...result });
});

module.exports = router;
module.exports.createIssue = createIssue;
module.exports.parseHeader = parseHeader;

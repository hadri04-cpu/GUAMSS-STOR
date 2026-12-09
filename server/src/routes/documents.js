const express = require('express');
const { query } = require('../db');
const { requireAuth, requireRole } = require('../middleware/auth');
const { int, today } = require('../validate');
const { bad } = require('../errors');
const kewps = require('../docs/kewps');
const { buildReport, REPORTS } = require('../docs/reports');
const { sendPdf } = require('../docs/pdf');
const { modelToWorkbook, sendWorkbook } = require('../docs/xlsx');
const { audit } = require('../services/audit');

const router = express.Router();
router.use(requireAuth);

async function output(req, res, model, baseName, docType, refType, refId) {
  const format = req.query.format || 'json';
  const safe = baseName.replace(/[^\w.-]+/g, '_');
  if (format === 'json') {
    const { header, ...rest } = model;
    return res.json({ ...rest, header: { ministry: header.ministry, department: header.department, hasLogo: header.hasLogo } });
  }
  await query(`INSERT INTO stock_documents(doc_type, ref_type, ref_id, ref_no, file_name, mime_type, params, generated_by)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [docType, refType || null, refId || null, model.ref_no || null, `${safe}.${format}`,
    format === 'pdf' ? 'application/pdf' : 'application/xlsx', JSON.stringify(req.query), req.user.id]);
  await audit(null, req, { action: 'JANA_DOKUMEN', entity: 'stock_documents', refNo: model.ref_no || docType, after: { docType, format, query: req.query } });
  if (format === 'pdf') return sendPdf(res, model, `${safe}.pdf`);
  if (format === 'xlsx') return sendWorkbook(res, modelToWorkbook(model), `${safe}.xlsx`);
  throw bad('Format tidak disokong');
}

const yearOf = (q) => int(q.year, 'Tahun', { min: 2000, max: 2100 }) || parseInt(today().slice(0, 4), 10);

router.get('/kewps1/:receiptId', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const id = int(req.params.receiptId, 'ID', { required: true });
  const m = await kewps.ps1(id, req.user);
  await output(req, res, m, `KEW.PS-1_${m.ref_no}`, 'KEW.PS-1', 'TERIMAAN', id);
});

router.get('/kewps3/:itemId', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const id = int(req.params.itemId, 'ID', { required: true });
  const m = await kewps.ps3(id, yearOf(req.query), req.user);
  await output(req, res, m, `KEW.PS-3_${m.ref_no}`, 'KEW.PS-3', 'STOK', id);
});

router.get('/kewps4', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const m = await kewps.ps4({ year: yearOf(req.query), categoryId: int(req.query.category_id, 'Kategori') }, req.user);
  await output(req, res, m, `KEW.PS-4_${m.year}`, 'KEW.PS-4');
});

router.get('/kewps8/:requestId', async (req, res) => {
  const id = int(req.params.requestId, 'ID', { required: true });
  const m = await kewps.ps8(id, req.user);
  await output(req, res, m, `KEW.PS-8_${m.ref_no}`, 'KEW.PS-8', 'PERMOHONAN', id);
});

router.get('/kewps14', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const m = await kewps.ps14({ year: yearOf(req.query), categoryId: int(req.query.category_id, 'Kategori') }, req.user);
  await output(req, res, m, `KEW.PS-14_${m.year}`, 'KEW.PS-14');
});

router.get('/reports', requireRole('ADMIN', 'PENYELARAS'), (_req, res) => {
  res.json(Object.entries(REPORTS).map(([key, v]) => ({ key, title: v.title })));
});

router.get('/reports/:type', requireRole('ADMIN', 'PENYELARAS'), async (req, res) => {
  const m = await buildReport(req.params.type, req.query, req.user);
  await output(req, res, m, `Laporan_${req.params.type}_${m.year}`, `LAPORAN_${req.params.type.toUpperCase()}`);
});

router.get('/history', requireRole('ADMIN', 'PENYELARAS'), async (_req, res) => {
  const { rows } = await query(`SELECT d.*, u.full_name AS generated_by_name FROM stock_documents d LEFT JOIN users u ON u.id=d.generated_by
    WHERE d.doc_type <> 'LAMPIRAN' ORDER BY d.id DESC LIMIT 200`);
  res.json(rows);
});

module.exports = router;

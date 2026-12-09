const ExcelJS = require('exceljs');

async function sendWorkbook(res, wb, fileName) {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  await wb.xlsx.write(res);
  res.end();
}

const thin = { style: 'thin', color: { argb: 'FF8A97A8' } };
const border = { top: thin, left: thin, bottom: thin, right: thin };

/** Tukar model dokumen kepada lembaran Excel */
function modelToWorkbook(model) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'GUAMSS e-STOR';
  const ws = wb.addWorksheet((model.code || 'Laporan').replace(/[^\w.-]/g, '_').slice(0, 30), {
    pageSetup: { paperSize: 9, orientation: model.orientation === 'landscape' ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  const ncols = Math.max(4, ...(model.sections || []).map((s) => s.columns.length));
  const title = (text, opts = {}) => {
    const r = ws.addRow([text]);
    ws.mergeCells(r.number, 1, r.number, ncols);
    r.getCell(1).font = { bold: !!opts.bold, size: opts.size || 11, color: opts.color ? { argb: opts.color } : undefined };
    r.getCell(1).alignment = { horizontal: opts.align || 'center', wrapText: true };
  };
  if (model.code) title(model.code, { align: 'right', bold: true });
  if (model.header) {
    if (model.header.ministry) title(model.header.ministry, { size: 10 });
    if (model.header.department) title(model.header.department, { bold: true, size: 12, color: 'FF1E3A5F' });
  }
  title(model.title, { bold: true, size: 13 });
  if (model.subtitle) title(model.subtitle, { size: 10 });
  const meta = [model.ref_no ? `No. Rujukan: ${model.ref_no}` : null, model.year ? `Tahun Kewangan: ${model.year}` : null].filter(Boolean).join('    ');
  if (meta) title(meta, { size: 9 });
  ws.addRow([]);
  for (const [k, v] of model.info || []) {
    const r = ws.addRow([k, v === null || v === undefined || v === '' ? '-' : v]);
    r.getCell(1).font = { bold: true };
    if (ncols > 2) ws.mergeCells(r.number, 2, r.number, ncols);
  }
  if ((model.info || []).length) ws.addRow([]);

  for (const sec of model.sections || []) {
    if (sec.title) { const r = ws.addRow([sec.title]); r.getCell(1).font = { bold: true, color: { argb: 'FF1E3A5F' } }; }
    const h = ws.addRow(sec.columns.map((c) => c.label));
    h.eachCell((cell) => {
      cell.font = { bold: true }; cell.border = border; cell.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8EDF3' } };
    });
    const addData = (obj, bold) => {
      const r = ws.addRow(sec.columns.map((c) => {
        const v = obj[c.key];
        if (v === null || v === undefined) return '';
        if (c.format === 'money' || c.format === 'qty' || c.format === 'number') return Number(v);
        if (c.format === 'date' && v) return String(v).slice(0, 10).split('-').reverse().join('/');
        return v;
      }));
      r.eachCell({ includeEmpty: true }, (cell, i) => {
        const col = sec.columns[i - 1];
        if (!col) return;
        cell.border = border;
        cell.alignment = { wrapText: true, vertical: 'top' };
        if (col.format === 'money') cell.numFmt = '#,##0.00';
        if (bold) cell.font = { bold: true };
      });
    };
    if (!sec.rows.length) addData({ [sec.columns[0].key]: sec.empty || 'Tiada rekod' });
    sec.rows.forEach((row) => addData(row, row._bold));
    if (sec.totals) addData(sec.totals, true);
    ws.addRow([]);
  }
  (model.notes || []).forEach((n) => { const r = ws.addRow([n]); r.getCell(1).font = { italic: true, size: 9 }; });
  if ((model.signatures || []).length) {
    ws.addRow([]);
    for (const s of model.signatures) {
      ws.addRow([s.label]).getCell(1).font = { bold: true };
      ws.addRow(['Tandatangan', '']);
      ws.addRow(['Nama', s.name || '']);
      ws.addRow(['Jawatan', s.position || '']);
      ws.addRow(['Tarikh', s.date || '']);
      ws.addRow([]);
    }
  }
  ws.addRow([`Dicetak pada: ${model.printed_at} — GUAMSS e-STOR`]).getCell(1).font = { size: 8, italic: true };
  // lebar lajur
  for (let i = 1; i <= ncols; i++) {
    let w = 10;
    for (const sec of model.sections || []) {
      const c = sec.columns[i - 1];
      if (c) w = Math.max(w, Math.min(40, (c.width || 1) * 9));
    }
    ws.getColumn(i).width = w;
  }
  return wb;
}

module.exports = { sendWorkbook, modelToWorkbook };

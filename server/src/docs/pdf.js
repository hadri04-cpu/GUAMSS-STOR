/**
 * Penjana PDF generik untuk model dokumen GUAMSS e-STOR (KEW.PS & laporan).
 * Model: { code, title, subtitle, ref_no, year, orientation, header:{ministry, department, logoPath}, info:[[label,value]],
 *          sections:[{title, columns:[{key,label,width,align,format}], rows, totals}], notes:[], signatures:[{label,name,position}], printed_at }
 */
const PDFDocument = require('pdfkit');
const fs = require('fs');
const { fmtCell } = require('./format');

const NAVY = '#1e3a5f';
const GREY = '#e8edf3';

function renderPdf(model) {
  const landscape = model.orientation === 'landscape';
  const doc = new PDFDocument({ size: 'A4', layout: landscape ? 'landscape' : 'portrait', margins: { top: 36, bottom: 48, left: 36, right: 36 }, bufferPages: true,
    info: { Title: `${model.code || ''} ${model.title}`.trim(), Author: 'GUAMSS e-STOR' } });
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottomLimit = () => doc.page.height - doc.page.margins.bottom - 10;

  // ---- Kepala dokumen
  const top = doc.y;
  if (model.code) {
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#000').text(model.code, left, top, { width, align: 'right' });
  }
  let textLeft = left;
  if (model.header && model.header.logoPath && fs.existsSync(model.header.logoPath)) {
    try { doc.image(model.header.logoPath, left, top, { fit: [52, 52] }); textLeft = left + 60; } catch { /* abaikan logo rosak */ }
  }
  doc.font('Helvetica').fontSize(9).fillColor('#333')
    .text((model.header && model.header.ministry) || '', textLeft, top + 4, { width: width - (textLeft - left) - 80 });
  doc.font('Helvetica-Bold').fontSize(12).fillColor(NAVY)
    .text((model.header && model.header.department) || '', textLeft, doc.y + 1, { width: width - (textLeft - left) - 80 });
  doc.y = Math.max(doc.y, top + 56);
  doc.moveTo(left, doc.y).lineTo(left + width, doc.y).lineWidth(1.2).strokeColor(NAVY).stroke();
  doc.moveDown(0.5);
  doc.font('Helvetica-Bold').fontSize(13).fillColor('#000').text(model.title, left, doc.y, { width, align: 'center' });
  if (model.subtitle) doc.font('Helvetica').fontSize(9.5).text(model.subtitle, { width, align: 'center' });
  const metaLine = [model.ref_no ? `No. Rujukan: ${model.ref_no}` : null, model.year ? `Tahun Kewangan: ${model.year}` : null].filter(Boolean).join('     ');
  if (metaLine) doc.font('Helvetica').fontSize(8.5).fillColor('#444').text(metaLine, { width, align: 'center' });
  doc.moveDown(0.6);

  // ---- Maklumat (grid 2 lajur)
  if (model.info && model.info.length) {
    const colW = width / 2;
    const labelW = 120;
    for (let i = 0; i < model.info.length; i += 2) {
      const y = doc.y;
      let maxY = y;
      [model.info[i], model.info[i + 1]].forEach((pair, j) => {
        if (!pair) return;
        const x = left + j * colW;
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#000').text(`${pair[0]}`, x, y, { width: labelW });
        const y1 = doc.y;
        doc.font('Helvetica').text(`: ${pair[1] === null || pair[1] === undefined || pair[1] === '' ? '-' : pair[1]}`, x + labelW, y, { width: colW - labelW - 6 });
        maxY = Math.max(maxY, y1, doc.y);
      });
      doc.y = maxY + 2;
      if (doc.y > bottomLimit()) doc.addPage();
    }
    doc.moveDown(0.5);
  }

  // ---- Jadual
  for (const sec of model.sections || []) {
    if (doc.y > bottomLimit() - 60) doc.addPage();
    if (sec.title) {
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(NAVY).text(sec.title, left, doc.y, { width });
      doc.moveDown(0.25);
    }
    drawTable(doc, sec, left, width, bottomLimit);
    doc.moveDown(0.8);
  }

  // ---- Nota
  if (model.notes && model.notes.length) {
    if (doc.y > bottomLimit() - 40) doc.addPage();
    doc.font('Helvetica-Oblique').fontSize(7.5).fillColor('#444');
    model.notes.forEach((n) => doc.text(n, left, doc.y, { width }));
    doc.moveDown(0.6);
  }

  // ---- Tandatangan
  if (model.signatures && model.signatures.length) {
    const per = Math.min(model.signatures.length, 3);
    const boxW = width / per;
    const rowsNeeded = Math.ceil(model.signatures.length / per);
    if (doc.y > bottomLimit() - 95 * rowsNeeded) doc.addPage();
    for (let r = 0; r < rowsNeeded; r++) {
      const y = doc.y + 6;
      let maxY = y;
      model.signatures.slice(r * per, r * per + per).forEach((s, i) => {
        const x = left + i * boxW + 6;
        const w = boxW - 18;
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#000').text(s.label, x, y, { width: w });
        const lineY = y + 42;
        doc.moveTo(x, lineY).lineTo(x + w, lineY).dash(2, { space: 2 }).strokeColor('#555').lineWidth(0.6).stroke().undash();
        doc.font('Helvetica').fontSize(8).text(`(Tandatangan)`, x, lineY + 2, { width: w });
        doc.text(`Nama    : ${s.name || '................................................'}`, x, doc.y + 2, { width: w });
        doc.text(`Jawatan : ${s.position || '..............................................'}`, x, doc.y + 1, { width: w });
        doc.text(`Tarikh  : ${s.date || '................................'}`, x, doc.y + 1, { width: w });
        maxY = Math.max(maxY, doc.y);
      });
      doc.y = maxY + 10;
    }
  }

  // ---- Kaki halaman
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    const savedBottom = doc.page.margins.bottom;
    const y = doc.page.height - savedBottom + 16;
    // Tulis di luar margin bawah tanpa mencetuskan halaman baharu automatik PDFKit.
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(7).fillColor('#666');
    doc.text(`GUAMSS e-STOR  |  Dicetak pada: ${model.printed_at}${model.printed_by ? `  oleh ${model.printed_by}` : ''}`, left, y, { width: width / 1.4, lineBreak: false });
    doc.text(`Halaman ${i - range.start + 1} / ${range.count}`, left, y, { width, align: 'right', lineBreak: false });
    doc.page.margins.bottom = savedBottom;
  }
  doc.end();
  return doc;
}

function drawTable(doc, sec, left, width, bottomLimit) {
  const cols = sec.columns;
  const totalW = cols.reduce((s, c) => s + (c.width || 1), 0);
  const widths = cols.map((c) => ((c.width || 1) / totalW) * width);
  const fontSize = sec.fontSize || (cols.length > 12 ? 6.2 : cols.length > 8 ? 7 : 8);
  const pad = 2.5;

  const rowHeight = (cells, bold) => {
    doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize);
    return Math.max(...cells.map((t, i) => doc.heightOfString(String(t), { width: widths[i] - pad * 2 }))) + pad * 2;
  };

  const drawRow = (cells, { bold = false, fill = null, color = '#000' } = {}) => {
    const h = rowHeight(cells, bold);
    if (doc.y + h > bottomLimit()) {
      doc.addPage();
      drawHeader();
    }
    const y = doc.y;
    let x = left;
    if (fill) doc.rect(left, y, width, h).fill(fill);
    cells.forEach((t, i) => {
      doc.rect(x, y, widths[i], h).lineWidth(0.4).strokeColor('#8a97a8').stroke();
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(fontSize).fillColor(color)
        .text(String(t), x + pad, y + pad, { width: widths[i] - pad * 2, align: cols[i].align || (['qty', 'money', 'number'].includes(cols[i].format) ? 'right' : 'left') });
      x += widths[i];
    });
    doc.y = y + h;
  };

  const drawHeader = () => drawRow(cols.map((c) => c.label), { bold: true, fill: GREY, color: '#0f2440' });

  drawHeader();
  if (!sec.rows.length) {
    drawRow(cols.map((_, i) => (i === 0 ? (sec.empty || 'Tiada rekod') : '')));
  }
  sec.rows.forEach((r) => drawRow(cols.map((c) => fmtCell(r[c.key], c.format)), { bold: !!r._bold, fill: r._bold ? '#f4f6f9' : null }));
  if (sec.totals) drawRow(cols.map((c) => (sec.totals[c.key] === undefined ? '' : fmtCell(sec.totals[c.key], c.format))), { bold: true, fill: '#f4f6f9' });
}

function sendPdf(res, model, fileName) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  renderPdf(model).pipe(res);
}

module.exports = { renderPdf, sendPdf };

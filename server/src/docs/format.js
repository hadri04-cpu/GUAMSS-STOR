const MONTHS = ['Jan', 'Feb', 'Mac', 'Apr', 'Mei', 'Jun', 'Jul', 'Ogo', 'Sep', 'Okt', 'Nov', 'Dis'];

function fmtMoney(n) {
  if (n === null || n === undefined || n === '') return '';
  return Number(n).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtQty(n) {
  if (n === null || n === undefined || n === '') return '';
  return Number(n).toLocaleString('en-MY', { maximumFractionDigits: 3 });
}
function fmtDate(d) {
  if (!d) return '';
  const s = typeof d === 'string' ? d : new Date(d).toISOString();
  const [y, m, day] = s.slice(0, 10).split('-');
  return `${day}/${m}/${y}`;
}
function fmtDateTime(d) {
  const dt = new Date(new Date(d).getTime() + 8 * 3600 * 1000);
  const iso = dt.toISOString();
  return `${fmtDate(iso)} ${iso.slice(11, 16)}`;
}
function fmtCell(v, format) {
  if (v === null || v === undefined) return '';
  switch (format) {
    case 'money': return fmtMoney(v);
    case 'qty': return fmtQty(v);
    case 'date': return fmtDate(v);
    case 'datetime': return fmtDateTime(v);
    default: return String(v);
  }
}

module.exports = { fmtMoney, fmtQty, fmtDate, fmtDateTime, fmtCell, MONTHS };

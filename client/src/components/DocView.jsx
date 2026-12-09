import { fmtDate, fmtDateTime, fmtMoney, fmtQty } from '../lib/format';

const fmt = (v, f) => {
  if (v === null || v === undefined || v === '') return '';
  if (f === 'money') return fmtMoney(v);
  if (f === 'qty') return fmtQty(v);
  if (f === 'number') return String(v);
  if (f === 'date') return fmtDate(v);
  if (f === 'datetime') return fmtDateTime(v);
  return String(v);
};
const right = (c) => c.align === 'right' || ['money', 'qty', 'number'].includes(c.format);

/** Paparan HTML bagi model dokumen (KEW.PS / laporan) — sama seperti versi PDF */
export default function DocView({ model }) {
  if (!model) return null;
  return (
    <div className="print-area mx-auto max-w-[1100px] bg-white p-6 text-[12px] text-black shadow-sm sm:p-8">
      <div className="flex items-start gap-3 border-b-2 border-navy-700 pb-3">
        {model.header?.hasLogo && <img src="/api/settings/logo" alt="Logo" className="h-14 w-14 object-contain" />}
        <div className="flex-1">
          <p className="text-[11px] text-slate-600">{model.header?.ministry}</p>
          <p className="text-base font-bold text-navy-700">{model.header?.department}</p>
        </div>
        {model.code && <p className="text-sm font-bold">{model.code}</p>}
      </div>
      <div className="my-4 text-center">
        <h2 className="text-lg font-bold">{model.title}</h2>
        {model.subtitle && <p className="text-[12px]">{model.subtitle}</p>}
        <p className="text-[11px] text-slate-600">{[model.ref_no && `No. Rujukan: ${model.ref_no}`, model.year && `Tahun Kewangan: ${model.year}`].filter(Boolean).join('     ')}</p>
      </div>
      {model.info?.length > 0 && (
        <div className="mb-4 grid gap-x-8 gap-y-1 sm:grid-cols-2">
          {model.info.map(([k, v], i) => <div key={i} className="grid grid-cols-5 gap-2"><span className="col-span-2 font-semibold">{k}</span><span className="col-span-3">: {v === null || v === undefined || v === '' ? '-' : String(v)}</span></div>)}
        </div>
      )}
      {model.sections?.map((s, i) => (
        <div key={i} className="mb-5">
          {s.title && <p className="mb-1 font-semibold text-navy-700">{s.title}</p>}
          <div className="overflow-x-auto">
            <table className="doc-table">
              <thead><tr>{s.columns.map((c) => <th key={c.key}>{c.label}</th>)}</tr></thead>
              <tbody>
                {s.rows.length === 0 && <tr><td colSpan={s.columns.length} className="text-center text-slate-500">{s.empty || 'Tiada rekod'}</td></tr>}
                {s.rows.map((r, j) => (
                  <tr key={j} className={r._bold ? 'bg-slate-50 font-semibold' : ''}>
                    {s.columns.map((c) => <td key={c.key} className={right(c) ? 'text-right tabular-nums' : c.align === 'center' ? 'text-center' : ''}>{fmt(r[c.key], c.format)}</td>)}
                  </tr>
                ))}
                {s.totals && <tr className="bg-slate-50 font-semibold">{s.columns.map((c) => <td key={c.key} className={right(c) ? 'text-right tabular-nums' : ''}>{fmt(s.totals[c.key], c.format)}</td>)}</tr>}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {model.notes?.map((n, i) => <p key={i} className="text-[10.5px] italic text-slate-600">{n}</p>)}
      {model.signatures?.length > 0 && (
        <div className="mt-6 grid gap-6 sm:grid-cols-3">
          {model.signatures.map((s, i) => (
            <div key={i} className="break-inside-avoid">
              <p className="font-semibold">{s.label}</p>
              <div className="mt-10 border-b border-dashed border-slate-500" />
              <p className="text-[11px]">(Tandatangan)</p>
              <p>Nama: {s.name || '.....................................'}</p>
              <p>Jawatan: {s.position || '..................................'}</p>
              <p>Tarikh: {s.date || '..........................'}</p>
            </div>
          ))}
        </div>
      )}
      <p className="mt-6 border-t pt-2 text-[10px] text-slate-500">GUAMSS e-STOR · Dicetak pada: {model.printed_at}{model.printed_by ? ` oleh ${model.printed_by}` : ''}</p>
    </div>
  );
}

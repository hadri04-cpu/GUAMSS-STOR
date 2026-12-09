import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { fmtQty } from '../lib/format';
import { cx } from './ui';

/** Pemilih stok dengan carian. items: senarai stok; value: item_id */
export default function ItemSelect({ items, value, onChange, exclude = [], placeholder = 'Pilih stok...', showBalance = true }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef(null);
  const selected = items.find((i) => String(i.id) === String(value));
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const list = useMemo(() => {
    const s = q.toLowerCase();
    return items.filter((i) => !exclude.includes(i.id) || String(i.id) === String(value))
      .filter((i) => !s || i.name.toLowerCase().includes(s) || (i.stock_code || '').toLowerCase().includes(s)).slice(0, 60);
  }, [items, q, exclude, value]);
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => setOpen((o) => !o)} className={cx('input flex items-center justify-between text-left', !selected && 'text-slate-400')}>
        <span className="truncate">{selected ? `${selected.stock_code} — ${selected.name}` : placeholder}</span>
        <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
      </button>
      {open && (
        <div className="absolute z-30 mt-1 w-full min-w-[280px] rounded-lg border border-slate-200 bg-white shadow-xl">
          <div className="relative border-b p-2"><Search className="pointer-events-none absolute top-4 left-4 h-4 w-4 text-slate-400" />
            <input autoFocus className="input pl-8" placeholder="Cari nama atau kod..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <ul className="max-h-64 overflow-y-auto py-1">
            {list.length === 0 && <li className="px-3 py-3 text-sm text-slate-500">Tiada padanan</li>}
            {list.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => { onChange(i); setOpen(false); setQ(''); }} className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm hover:bg-sky-50">
                  <span className="min-w-0"><span className="block truncate font-medium">{i.name}</span><span className="text-xs text-slate-500">{i.stock_code}</span></span>
                  {showBalance && <span className={cx('whitespace-nowrap text-xs', i.current_qty <= 0 ? 'text-red-600' : 'text-slate-500')}>Baki {fmtQty(i.current_qty)} {i.unit}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

import { useState } from 'react';
import { BarChart3, Eye } from 'lucide-react';
import { api } from '../lib/api';
import { MONTHS, thisYear } from '../lib/format';
import { useMaster } from '../lib/master';
import DocView from '../components/DocView';
import { DocActions } from '../components/DocLauncher';
import { Button, Card, ErrorBox, Field, PageHeader, Spinner, useLoad, cx } from '../components/ui';

const years = Array.from({ length: 6 }, (_, i) => thisYear() - i);

export default function Reports() {
  const m = useMaster(['categories', 'departments']);
  const list = useLoad(() => api.get('/documents/reports'), []);
  const [type, setType] = useState('baki');
  const [mode, setMode] = useState('year');
  const [f, setF] = useState({ year: thisYear(), month: '', quarter: '', from: '', to: '', category_id: '', item_name: '', department: '' });
  const [state, setState] = useState({});
  const [url, setUrl] = useState(null);
  const run = async () => {
    const p = { category_id: f.category_id, item_name: f.item_name, department: f.department };
    if (mode === 'range') Object.assign(p, { from: f.from, to: f.to });
    else Object.assign(p, { year: f.year, ...(mode === 'month' ? { month: f.month || 1 } : {}), ...(mode === 'quarter' ? { quarter: f.quarter || 1 } : {}) });
    const u = `/documents/reports/${type}?${new URLSearchParams(Object.entries(p).filter(([, v]) => v)).toString()}`;
    setUrl(u);
    setState({ loading: true });
    try { setState({ data: await api.get(u) }); } catch (e) { setState({ error: e }); }
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <PageHeader title="Laporan & Analisis" subtitle="Laporan stok mengikut tempoh, kategori dan unit — boleh dicetak dan dieksport" icon={BarChart3} />
      <div className="grid gap-6 lg:grid-cols-4">
        <Card title="Jenis Laporan" bodyClass="p-2" className="no-print">
          {list.loading ? <Spinner /> : (list.data || []).map((r, i) => (
            <button key={r.key} type="button" onClick={() => { setType(r.key); setState({}); }} className={cx('flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm', type === r.key ? 'bg-navy-700 text-white' : 'hover:bg-slate-100')}>
              <span className={cx('w-5 text-xs', type === r.key ? 'text-sky-200' : 'text-slate-400')}>{i + 1}.</span>{r.title.replace('LAPORAN ', '').toLowerCase().replace(/(^|\s)\S/g, (s) => s.toUpperCase())}
            </button>
          ))}
        </Card>
        <div className="space-y-6 lg:col-span-3">
          <Card title="Penapis" className="no-print">
            <div className="mb-4 flex flex-wrap gap-1">
              {[['year', 'Tahun'], ['quarter', 'Suku Tahun'], ['month', 'Bulan'], ['range', 'Julat Tarikh']].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setMode(k)} className={cx('rounded-lg px-3 py-1.5 text-sm', mode === k ? 'bg-sky-100 font-semibold text-navy-800' : 'text-slate-600 hover:bg-slate-100')}>{l}</button>
              ))}
            </div>
            <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {mode !== 'range' && <Field label="Tahun"><select className="input" value={f.year} onChange={set('year')}>{years.map((y) => <option key={y}>{y}</option>)}</select></Field>}
              {mode === 'quarter' && <Field label="Suku tahun"><select className="input" value={f.quarter} onChange={set('quarter')}>{[1, 2, 3, 4].map((q) => <option key={q} value={q}>Suku {q}</option>)}</select></Field>}
              {mode === 'month' && <Field label="Bulan"><select className="input" value={f.month} onChange={set('month')}>{MONTHS.map((mm, i) => <option key={mm} value={i + 1}>{mm}</option>)}</select></Field>}
              {mode === 'range' && <><Field label="Tarikh mula"><input type="date" className="input" value={f.from} onChange={set('from')} /></Field><Field label="Tarikh akhir"><input type="date" className="input" value={f.to} onChange={set('to')} /></Field></>}
              <Field label="Kategori"><select className="input" value={f.category_id} onChange={set('category_id')}><option value="">Semua</option>{m.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
              <Field label="Nama stok"><input className="input" value={f.item_name} onChange={set('item_name')} placeholder="Sebahagian nama" /></Field>
              <Field label="Unit / Jabatan"><input className="input" list="rep-deps" value={f.department} onChange={set('department')} /><datalist id="rep-deps">{m.departments.map((d) => <option key={d.id} value={d.name} />)}</datalist></Field>
              <Button icon={Eye} onClick={run}>Jana Laporan</Button>
            </div>
          </Card>
          {state.loading && <Spinner />}
          {state.error && <ErrorBox error={state.error} />}
          {state.data && (
            <>
              <div className="flex flex-wrap justify-end gap-2 no-print"><DocActions url={url} name={`Laporan_${type}`} /></div>
              <div className="overflow-x-auto rounded-xl bg-slate-200 p-3 sm:p-6"><DocView model={state.data} /></div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

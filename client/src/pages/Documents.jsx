import { useEffect, useState } from 'react';
import { FileText, Eye } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate, fmtDateTime, thisYear } from '../lib/format';
import { useMaster } from '../lib/master';
import DocView from '../components/DocView';
import { DocActions } from '../components/DocLauncher';
import ItemSelect from '../components/ItemSelect';
import { Alert, Button, Card, ErrorBox, Field, PageHeader, Spinner, Table, useLoad, cx } from '../components/ui';

const DOCS = [
  { code: 'kewps1', name: 'KEW.PS-1', title: 'Borang Terimaan Barang-Barang', needs: 'receipt' },
  { code: 'kewps3', name: 'KEW.PS-3', title: 'Kad Daftar Stok', needs: 'item' },
  { code: 'kewps4', name: 'KEW.PS-4', title: 'Senarai Daftar Stok', needs: 'yearcat' },
  { code: 'kewps8', name: 'KEW.PS-8', title: 'Borang Permohonan Stok', needs: 'request' },
  { code: 'kewps14', name: 'KEW.PS-14', title: 'Laporan Kedudukan Semasa Stok', needs: 'yearcat' },
];
const years = Array.from({ length: 6 }, (_, i) => thisYear() - i);

export default function Documents() {
  const m = useMaster(['categories']);
  const [doc, setDoc] = useState(DOCS[0]);
  const [p, setP] = useState({ year: thisYear(), category_id: '', receipt: '', item: '', request: '' });
  const [opts, setOpts] = useState({ receipts: [], items: [], requests: [] });
  const [url, setUrl] = useState(null);
  const [model, setModel] = useState({});
  const history = useLoad(() => api.get('/documents/history'), [url]);
  useEffect(() => {
    Promise.all([api.get('/receipts'), api.get('/items'), api.get('/requests')]).then(([receipts, items, requests]) => setOpts({ receipts, items, requests })).catch(() => {});
  }, []);
  const buildUrl = () => {
    const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString();
    switch (doc.needs) {
      case 'receipt': return p.receipt ? `/documents/kewps1/${p.receipt}` : null;
      case 'item': return p.item ? `/documents/kewps3/${p.item}?${qs({ year: p.year })}` : null;
      case 'request': return p.request ? `/documents/kewps8/${p.request}` : null;
      default: return `/documents/${doc.code}?${qs({ year: p.year, category_id: p.category_id })}`;
    }
  };
  const preview = async () => {
    const u = buildUrl();
    setUrl(u);
    if (!u) return setModel({ error: { message: 'Sila lengkapkan pilihan dokumen' } });
    setModel({ loading: true });
    try { setModel({ data: await api.get(u) }); } catch (e) { setModel({ error: e }); }
  };
  return (
    <>
      <PageHeader title="Dokumen KEW.PS" subtitle="Jana, cetak dan muat turun dokumen pengurusan stor" icon={FileText} />
      <Alert type="warn" className="mb-6 no-print">Templat KEW.PS dijana mengikut medan keperluan sistem. <b>Sahkan susun atur berdasarkan format rasmi semasa</b> sebelum digunakan untuk urusan rasmi kerajaan.</Alert>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 no-print">
        {DOCS.map((d) => (
          <button key={d.code} type="button" onClick={() => { setDoc(d); setModel({}); setUrl(null); }}
            className={cx('card p-4 text-left transition hover:shadow-md', doc.code === d.code && 'ring-2 ring-navy-600')}>
            <p className="text-sm font-bold text-navy-700">{d.name}</p><p className="text-xs text-slate-600">{d.title}</p>
          </button>
        ))}
      </div>
      <Card className="mb-6 no-print" title={`${doc.name} — ${doc.title}`}>
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {doc.needs === 'receipt' && (
            <Field label="Penerimaan" className="lg:col-span-2"><select className="input" value={p.receipt} onChange={(e) => setP({ ...p, receipt: e.target.value })}><option value="">— Pilih —</option>{opts.receipts.map((r) => <option key={r.id} value={r.id}>{r.receipt_no} · {fmtDate(r.receipt_date)} · {r.supplier_name || '-'}</option>)}</select></Field>
          )}
          {doc.needs === 'request' && (
            <Field label="Permohonan" className="lg:col-span-2"><select className="input" value={p.request} onChange={(e) => setP({ ...p, request: e.target.value })}><option value="">— Pilih —</option>{opts.requests.map((r) => <option key={r.id} value={r.id}>{r.request_no} · {r.requester_name}</option>)}</select></Field>
          )}
          {doc.needs === 'item' && <Field label="Stok" className="lg:col-span-2"><ItemSelect items={opts.items} value={p.item} onChange={(x) => setP({ ...p, item: x.id })} /></Field>}
          {['item', 'yearcat'].includes(doc.needs) && (
            <Field label="Tahun kewangan"><select className="input" value={p.year} onChange={(e) => setP({ ...p, year: e.target.value })}>{years.map((y) => <option key={y}>{y}</option>)}</select></Field>
          )}
          {doc.needs === 'yearcat' && (
            <Field label="Kategori"><select className="input" value={p.category_id} onChange={(e) => setP({ ...p, category_id: e.target.value })}><option value="">Semua kategori</option>{m.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
          )}
          <div className="flex flex-wrap gap-2"><Button icon={Eye} onClick={preview}>Pratonton</Button></div>
        </div>
      </Card>
      {model.loading && <Spinner />}
      {model.error && <ErrorBox error={model.error} />}
      {model.data && (
        <>
          <div className="mb-3 flex flex-wrap justify-end gap-2 no-print"><DocActions url={url} name={`${doc.name}_${model.data.ref_no || ''}`} /></div>
          <div className="overflow-x-auto rounded-xl bg-slate-200 p-3 sm:p-6"><DocView model={model.data} /></div>
        </>
      )}
      <Card title="Sejarah Penjanaan Dokumen" className="mt-6 no-print" bodyClass="p-0">
        {history.loading ? <Spinner /> : <Table rows={(history.data || []).slice(0, 20)} empty="Belum ada dokumen dijana" columns={[
          { key: 'created_at', label: 'Masa', render: (r) => fmtDateTime(r.created_at) },
          { key: 'doc_type', label: 'Dokumen' }, { key: 'ref_no', label: 'Rujukan' }, { key: 'file_name', label: 'Fail' },
          { key: 'generated_by_name', label: 'Oleh' },
        ]} />}
      </Card>
    </>
  );
}

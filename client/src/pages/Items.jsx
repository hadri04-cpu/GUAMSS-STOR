import { useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Package, Plus, Search, FileDown, FileUp, FileSpreadsheet } from 'lucide-react';
import { api, download } from '../lib/api';
import { isCoord, useAuth } from '../lib/auth';
import { fmtMoney, fmtQty, LEVEL_STATUS } from '../lib/format';
import { useMaster } from '../lib/master';
import ItemForm from '../components/ItemForm';
import { Alert, Badge, Button, Card, ErrorBox, Modal, PageHeader, Spinner, StatusBadge, Table, useLoad, useToast } from '../components/ui';

export default function Items() {
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [sp, setSp] = useSearchParams();
  const m = useMaster(['categories', 'locations']);
  const [q, setQ] = useState(sp.get('q') || '');
  const filters = { category_id: sp.get('category_id') || '', location_id: sp.get('location_id') || '', status: sp.get('status') || '', level: sp.get('level') || '' };
  const qs = new URLSearchParams(Object.entries({ ...filters, q: sp.get('q') || '' }).filter(([, v]) => v)).toString();
  const { data, loading, error, reload } = useLoad(() => api.get(`/items?${qs}`), [qs]);
  const [formOpen, setFormOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const setFilter = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  const total = useMemo(() => (data || []).reduce((s, r) => s + r.current_value, 0), [data]);

  return (
    <>
      <PageHeader title="Daftar Stok" subtitle="Senarai semua stok berdaftar, baki dan nilai semasa" icon={Package}
        actions={<>
          <Button variant="secondary" icon={FileDown} onClick={() => download(`/items/export?${qs}`, 'senarai-stok.xlsx').catch((e) => toast.error(e.message))}>Eksport Excel</Button>
          {isCoord(user) && <Button variant="secondary" icon={FileUp} onClick={() => setImportOpen(true)}>Import Excel</Button>}
          {isCoord(user) && <Button icon={Plus} onClick={() => setFormOpen(true)}>Daftar Stok</Button>}
        </>} />
      <Card bodyClass="p-0">
        <div className="grid gap-3 border-b border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-5">
          <form className="relative lg:col-span-2" onSubmit={(e) => { e.preventDefault(); setFilter('q', q); }}>
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="Cari nama, kod, no. daftar... (Enter)" value={q} onChange={(e) => setQ(e.target.value)} onBlur={() => setFilter('q', q)} />
          </form>
          <select className="input" value={filters.category_id} onChange={(e) => setFilter('category_id', e.target.value)}>
            <option value="">Semua kategori</option>{m.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select className="input" value={filters.location_id} onChange={(e) => setFilter('location_id', e.target.value)}>
            <option value="">Semua lokasi</option>{m.locations.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <div className="flex gap-2">
            <select className="input" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">Semua status</option><option value="AKTIF">Aktif</option><option value="TIDAK_AKTIF">Tidak Aktif</option>
            </select>
            <select className="input" value={filters.level} onChange={(e) => setFilter('level', e.target.value)}>
              <option value="">Semua paras</option><option value="MINIMUM">Bawah minimum</option><option value="HABIS">Habis</option>
            </select>
          </div>
        </div>
        {error ? <div className="p-4"><ErrorBox error={error} onRetry={reload} /></div> : loading ? <Spinner /> : (
          <>
            <Table rows={data} onRowClick={(r) => nav(`/stok/${r.id}`)} empty="Tiada stok dijumpai"
              columns={[
                { key: 'reg_no', label: 'No. Daftar', className: 'font-mono text-xs' },
                { key: 'stock_code', label: 'Kod Stok' },
                { key: 'name', label: 'Nama Stok', render: (r) => <div><p className="font-medium text-slate-800">{r.name}</p><p className="text-xs text-slate-500">{r.category_name}{r.location_name ? ` · ${r.location_name}` : ''}</p></div> },
                { key: 'current_qty', label: 'Baki', align: 'right', render: (r) => `${fmtQty(r.current_qty)} ${r.unit}` },
                { key: 'current_value', label: 'Nilai (RM)', align: 'right', render: (r) => fmtMoney(r.current_value) },
                { key: 'level', label: 'Paras', render: (r) => <StatusBadge map={LEVEL_STATUS} value={r.level_status} /> },
                { key: 'status', label: 'Status', render: (r) => r.status === 'AKTIF' ? <Badge color="green">Aktif</Badge> : <Badge color="gray">Tidak Aktif</Badge> },
              ]} />
            {data.length > 0 && <div className="flex justify-between border-t px-4 py-3 text-sm text-slate-600"><span>{data.length} jenis stok</span><span>Jumlah nilai: <b>RM {fmtMoney(total)}</b></span></div>}
          </>
        )}
      </Card>
      <ItemForm open={formOpen} onClose={() => setFormOpen(false)} onSaved={reload} />
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} onDone={reload} />
    </>
  );
}

function ImportModal({ open, onClose, onDone }) {
  const toast = useToast();
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const submit = async () => {
    const file = ref.current?.files?.[0];
    if (!file) return setErr({ message: 'Sila pilih fail' });
    setBusy(true); setErr(null);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const r = await api.upload('/items/import', fd);
      toast.success(`${r.created} stok berjaya diimport`);
      onDone(); onClose();
    } catch (e) { setErr(e); } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="Import Senarai Stok daripada Excel"
      footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button loading={busy} icon={FileUp} onClick={submit}>Import</Button></>}>
      <div className="space-y-4 text-sm">
        <Alert type="info">Gunakan templat yang disediakan. Import adalah "semua atau tiada" — jika ada baris yang salah, tiada data akan disimpan dan senarai ralat dipaparkan.</Alert>
        <Button variant="light" icon={FileSpreadsheet} onClick={() => download('/items/import/template', 'templat-import-stok.xlsx')}>Muat turun templat</Button>
        <input ref={ref} type="file" accept=".xlsx" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-navy-700 file:px-4 file:py-2 file:text-white" />
        {err && <Alert type="error">{err.message}
          {err.details?.errors && <ul className="mt-2 list-disc pl-5">{err.details.errors.slice(0, 20).map((e) => <li key={e.row}>Baris {e.row}: {e.error}</li>)}</ul>}
        </Alert>}
      </div>
    </Modal>
  );
}

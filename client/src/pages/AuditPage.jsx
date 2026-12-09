import { useState } from 'react';
import { ShieldCheck, Search } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import { Button, Card, ErrorBox, Modal, PageHeader, Spinner, Table, useLoad } from '../components/ui';

export default function AuditPage() {
  const [f, setF] = useState({ from: '', to: '', user: '', action: '', ref: '' });
  const [applied, setApplied] = useState(f);
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams(Object.entries({ ...applied, page }).filter(([, v]) => v)).toString();
  const { data, loading, error } = useLoad(() => api.get(`/audit?${qs}`), [qs]);
  const [view, setView] = useState(null);
  return (
    <>
      <PageHeader title="Audit Log" subtitle="Rekod kekal semua aktiviti pengguna — tidak boleh diubah atau dipadam" icon={ShieldCheck} />
      <Card bodyClass="p-0">
        <form className="grid gap-3 border-b p-4 sm:grid-cols-3 lg:grid-cols-6" onSubmit={(e) => { e.preventDefault(); setPage(1); setApplied(f); }}>
          <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="Dari" />
          <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="Hingga" />
          <input className="input" placeholder="Pengguna" value={f.user} onChange={(e) => setF({ ...f, user: e.target.value })} />
          <input className="input" placeholder="Aktiviti (cth. LULUS)" value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} />
          <input className="input" placeholder="No. rujukan" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} />
          <Button type="submit" variant="secondary" icon={Search}>Tapis</Button>
        </form>
        {error ? <ErrorBox error={error} /> : loading ? <Spinner /> : (
          <Table rows={data} onRowClick={setView} empty="Tiada rekod" columns={[
            { key: 'created_at', label: 'Tarikh & Masa', render: (r) => fmtDateTime(r.created_at) },
            { key: 'username', label: 'Pengguna', render: (r) => r.username || '-' },
            { key: 'action', label: 'Aktiviti', className: 'font-medium' },
            { key: 'entity', label: 'Rekod', render: (r) => `${r.entity || '-'}${r.entity_id ? ` #${r.entity_id}` : ''}` },
            { key: 'ref_no', label: 'Rujukan' },
            { key: 'ip', label: 'IP', className: 'text-xs text-slate-500' },
          ]} />
        )}
        <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
          <Button size="sm" variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Sebelum</Button>
          <span>Halaman {page}</span>
          <Button size="sm" variant="secondary" disabled={!data || data.length < 100} onClick={() => setPage(page + 1)}>Seterusnya</Button>
        </div>
      </Card>
      <Modal open={!!view} onClose={() => setView(null)} title={`Audit: ${view?.action}`} size="xl">
        {view && (
          <div className="space-y-3 text-sm">
            <p><b>{view.username || 'Sistem'}</b> · {fmtDateTime(view.created_at)} · {view.entity} #{view.entity_id} {view.ref_no && `· ${view.ref_no}`}</p>
            <div className="grid gap-3 md:grid-cols-2">
              <div><p className="mb-1 font-semibold">Data sebelum</p><pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{view.before_data ? JSON.stringify(view.before_data, null, 2) : '—'}</pre></div>
              <div><p className="mb-1 font-semibold">Data selepas</p><pre className="max-h-96 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{view.after_data ? JSON.stringify(view.after_data, null, 2) : '—'}</pre></div>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}

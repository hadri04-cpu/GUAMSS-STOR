import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PackageMinus, Plus, Search } from 'lucide-react';
import { api } from '../lib/api';
import { isCoord, useAuth } from '../lib/auth';
import { fmtDate, fmtMoney, TXN_STATUS } from '../lib/format';
import { Badge, Button, Card, ErrorBox, PageHeader, Spinner, StatusBadge, Table, useLoad } from '../components/ui';

export default function Issues() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ q: '', from: '', to: '', status: '' });
  const [applied, setApplied] = useState(f);
  const qs = new URLSearchParams(Object.entries(applied).filter(([, v]) => v)).toString();
  const { data, loading, error, reload } = useLoad(() => api.get(`/issues?${qs}`), [qs]);
  return (
    <>
      <PageHeader title="Pengeluaran Stok" subtitle="Rekod pengeluaran stok kepada pemohon / unit" icon={PackageMinus}
        actions={isCoord(user) && <Button icon={Plus} onClick={() => nav('/pengeluaran/baru')}>Pengeluaran Terus</Button>} />
      <Card bodyClass="p-0">
        <form className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(e) => { e.preventDefault(); setApplied(f); }}>
          <div className="relative lg:col-span-2"><Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="No. keluaran, penerima, unit, BPSI..." value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
          <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="Dari" />
          <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="Hingga" />
          <div className="flex gap-2">
            <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Semua</option><option value="DRAF">Draf</option><option value="DISAHKAN">Disahkan</option><option value="DIBATALKAN">Dibatalkan</option></select>
            <Button type="submit" variant="secondary">Tapis</Button>
          </div>
        </form>
        {error ? <ErrorBox error={error} onRetry={reload} /> : loading ? <Spinner /> : (
          <Table rows={data} onRowClick={(r) => nav(`/pengeluaran/${r.id}`)} empty="Tiada rekod pengeluaran" columns={[
            { key: 'issue_no', label: 'No. Keluaran', className: 'font-medium' },
            { key: 'issue_date', label: 'Tarikh', render: (r) => fmtDate(r.issue_date) },
            { key: 'recipient_name', label: 'Penerima' },
            { key: 'department_name', label: 'Unit/Jabatan' },
            { key: 'request_no', label: 'Permohonan', render: (r) => r.request_no || <Badge>Terus</Badge> },
            { key: 'total_value', label: 'Nilai (RM)', align: 'right', render: (r) => fmtMoney(r.total_value) },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge map={TXN_STATUS} value={r.status} /> },
            { key: 'rc', label: 'Terima', render: (r) => (r.received_confirmed_at ? <Badge color="emerald">Disahkan</Badge> : r.request_no && r.status === 'DISAHKAN' ? <Badge color="amber">Belum</Badge> : '-') },
          ]} />
        )}
      </Card>
    </>
  );
}

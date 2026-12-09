import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardCheck, Search } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate, fmtDateTime, REQUEST_STATUS } from '../lib/format';
import { Card, ErrorBox, PageHeader, Spinner, StatusBadge, Table, useLoad, cx } from '../components/ui';

const TABS = [
  { key: 'DIHANTAR,DALAM_SEMAKAN', label: 'Perlu Disemak' },
  { key: 'DILULUSKAN,DILULUSKAN_SEBAHAGIAN,MENUNGGU_PENGELUARAN', label: 'Menunggu Pengeluaran' },
  { key: 'DIKELUARKAN', label: 'Menunggu Pengesahan Terima' },
  { key: 'SELESAI', label: 'Selesai' },
  { key: 'DITOLAK,DIBATALKAN', label: 'Ditolak / Dibatalkan' },
  { key: '', label: 'Semua' },
];

export default function RequestReview() {
  const nav = useNavigate();
  const [tab, setTab] = useState(TABS[0].key);
  const [q, setQ] = useState('');
  const [applied, setApplied] = useState('');
  const qs = new URLSearchParams(Object.entries({ status: tab, q: applied }).filter(([, v]) => v)).toString();
  const { data, loading, error, reload } = useLoad(() => api.get(`/requests?${qs}`), [qs]);
  return (
    <>
      <PageHeader title="Semakan Permohonan Stok" subtitle="Semak, luluskan atau tolak permohonan daripada Guru dan AKP" icon={ClipboardCheck} />
      <Card bodyClass="p-0">
        <div className="flex flex-col gap-3 border-b p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1">
            {TABS.map((t) => <button key={t.label} type="button" onClick={() => setTab(t.key)} className={cx('rounded-lg px-3 py-1.5 text-sm font-medium', tab === t.key ? 'bg-navy-700 text-white' : 'text-slate-600 hover:bg-slate-100')}>{t.label}</button>)}
          </div>
          <form className="relative w-full lg:w-72" onSubmit={(e) => { e.preventDefault(); setApplied(q); }}>
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="No., pemohon, unit..." value={q} onChange={(e) => setQ(e.target.value)} />
          </form>
        </div>
        {error ? <ErrorBox error={error} onRetry={reload} /> : loading ? <Spinner /> : (
          <Table rows={data} onRowClick={(r) => nav(`/permohonan/${r.id}`)} empty="Tiada permohonan dalam kategori ini" columns={[
            { key: 'request_no', label: 'No. Permohonan', className: 'font-medium' },
            { key: 'submitted_at', label: 'Dihantar', render: (r) => fmtDateTime(r.submitted_at) },
            { key: 'requester_name', label: 'Pemohon', render: (r) => <div><p>{r.requester_name}</p><p className="text-xs text-slate-500">{r.requester_position}</p></div> },
            { key: 'department_name', label: 'Unit/Jabatan' },
            { key: 'item_count', label: 'Bil. Stok', align: 'right' },
            { key: 'request_date', label: 'Tarikh', render: (r) => fmtDate(r.request_date) },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge map={REQUEST_STATUS} value={r.status} /> },
          ]} />
        )}
      </Card>
    </>
  );
}

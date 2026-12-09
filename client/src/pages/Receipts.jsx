import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PackagePlus, Plus, Search } from 'lucide-react';
import { api } from '../lib/api';
import { isCoord, useAuth } from '../lib/auth';
import { fmtDate, fmtMoney, TXN_STATUS } from '../lib/format';
import { Button, Card, ErrorBox, PageHeader, Spinner, StatusBadge, Table, useLoad } from '../components/ui';

export default function Receipts() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ q: '', from: '', to: '', status: '' });
  const [applied, setApplied] = useState(f);
  const qs = new URLSearchParams(Object.entries(applied).filter(([, v]) => v)).toString();
  const { data, loading, error, reload } = useLoad(() => api.get(`/receipts?${qs}`), [qs]);
  return (
    <>
      <PageHeader title="Penerimaan Stok" subtitle="Rekod penerimaan barang ke stor (KEW.PS-1)" icon={PackagePlus}
        actions={isCoord(user) && <Button icon={Plus} onClick={() => nav('/penerimaan/baru')}>Rekod Penerimaan</Button>} />
      <Card bodyClass="p-0">
        <form className="grid gap-3 border-b p-4 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(e) => { e.preventDefault(); setApplied(f); }}>
          <div className="relative lg:col-span-2"><Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
            <input className="input pl-9" placeholder="No. terimaan, pembekal, nama stok..." value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
          <input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="Dari" />
          <input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="Hingga" />
          <div className="flex gap-2">
            <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Semua</option><option value="DISAHKAN">Disahkan</option><option value="DIBATALKAN">Dibatalkan</option></select>
            <Button type="submit" variant="secondary">Tapis</Button>
          </div>
        </form>
        {error ? <ErrorBox error={error} onRetry={reload} /> : loading ? <Spinner /> : (
          <Table rows={data} onRowClick={(r) => nav(`/penerimaan/${r.id}`)} empty="Tiada rekod penerimaan" columns={[
            { key: 'receipt_no', label: 'No. Terimaan', className: 'font-medium' },
            { key: 'receipt_date', label: 'Tarikh', render: (r) => fmtDate(r.receipt_date) },
            { key: 'supplier_name', label: 'Pembekal' },
            { key: 'receipt_type', label: 'Jenis' },
            { key: 'order_no', label: 'No. Pesanan' },
            { key: 'total_value', label: 'Jumlah (RM)', align: 'right', render: (r) => fmtMoney(r.total_value) },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge map={TXN_STATUS} value={r.status} /> },
          ]} />
        )}
      </Card>
    </>
  );
}

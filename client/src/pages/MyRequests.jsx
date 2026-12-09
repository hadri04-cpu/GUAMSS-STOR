import { useNavigate } from 'react-router-dom';
import { ClipboardList, FilePlus2 } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDate, REQUEST_STATUS } from '../lib/format';
import { Button, Card, ErrorBox, PageHeader, Spinner, StatusBadge, Table, useLoad } from '../components/ui';

export default function MyRequests() {
  const nav = useNavigate();
  const { data, loading, error, reload } = useLoad(() => api.get('/requests?mine=1'), []);
  return (
    <>
      <PageHeader title="Permohonan Saya" subtitle="Sejarah dan status permohonan stok anda" icon={ClipboardList}
        actions={<Button icon={FilePlus2} onClick={() => nav('/katalog')}>Permohonan Baharu</Button>} />
      <Card bodyClass="p-0">
        {error ? <ErrorBox error={error} onRetry={reload} /> : loading ? <Spinner /> : (
          <Table rows={data} onRowClick={(r) => nav(`/permohonan/${r.id}`)} empty="Anda belum membuat sebarang permohonan" columns={[
            { key: 'request_no', label: 'No. Permohonan', render: (r) => r.request_no || <span className="text-slate-400">(Draf)</span> },
            { key: 'request_date', label: 'Tarikh', render: (r) => fmtDate(r.request_date) },
            { key: 'item_count', label: 'Bil. Stok', align: 'right' },
            { key: 'purpose', label: 'Tujuan', className: 'max-w-xs truncate' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge map={REQUEST_STATUS} value={r.status} /> },
          ]} />
        )}
      </Card>
    </>
  );
}

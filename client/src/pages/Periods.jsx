import { useState } from 'react';
import { CalendarRange, Lock, Plus } from 'lucide-react';
import { api } from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { fmtDateTime, thisYear } from '../lib/format';
import { Alert, Badge, Button, Card, ConfirmModal, ErrorBox, PageHeader, Spinner, Table, useLoad, useToast } from '../components/ui';

export default function Periods() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => api.get('/periods'), []);
  const [closing, setClosing] = useState(null);
  return (
    <>
      <PageHeader title="Tahun Kewangan" subtitle="Penutupan tahun mengira baki akhir & membawa hadapan ke tahun berikutnya" icon={CalendarRange}
        actions={isAdmin(user) && <Button variant="secondary" icon={Plus} onClick={() => {
          const y = window.prompt('Tahun kewangan baharu (cth. 2027):', String(thisYear() + 1));
          if (y) api.post('/periods', { year: Number(y) }).then(() => { toast.success('Tahun kewangan ditambah'); reload(); }).catch((e) => toast.error(e.message));
        }}>Tambah Tahun</Button>} />
      <Alert type="info" className="mb-4">Selepas ditutup, transaksi bertarikh dalam tahun tersebut tidak dibenarkan lagi. Pastikan verifikasi stok dan pelarasan telah selesai sebelum menutup tahun.</Alert>
      <Card bodyClass="p-0">
        {error ? <ErrorBox error={error} /> : loading ? <Spinner /> : (
          <Table rows={data} columns={[
            { key: 'year', label: 'Tahun', className: 'font-semibold' },
            { key: 'status', label: 'Status', render: (r) => (r.status === 'BUKA' ? <Badge color="green">Dibuka</Badge> : <Badge color="gray">Ditutup</Badge>) },
            { key: 'closed_at', label: 'Ditutup pada', render: (r) => (r.closed_at ? `${fmtDateTime(r.closed_at)} oleh ${r.closed_by_name}` : '-') },
            { key: 'a', label: '', align: 'right', render: (r) => r.status === 'BUKA' && <Button size="sm" variant="danger" icon={Lock} onClick={() => setClosing(r.year)}>Tutup Tahun</Button> },
          ]} />
        )}
      </Card>
      <ConfirmModal open={!!closing} onClose={() => setClosing(null)} title={`Tutup tahun kewangan ${closing}`} variant="danger" confirmText="Tutup Tahun" typeToConfirm={`TUTUP ${closing}`}
        message="Baki akhir setiap stok akan direkodkan sebagai baki bawa hadapan tahun berikutnya. Tindakan ini tidak boleh diundur."
        onConfirm={async ({ typed }) => {
          try { const r = await api.post(`/periods/${closing}/close`, { confirm: typed }); toast.success(`Tahun ${closing} ditutup. ${r.items} stok dibawa hadapan.`); setClosing(null); reload(); } catch (e) { toast.error(e.message); }
        }} />
    </>
  );
}

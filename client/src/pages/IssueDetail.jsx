import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, XCircle, PackageMinus, FileText } from 'lucide-react';
import { api } from '../lib/api';
import { isCoord, isStaff, useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime, fmtMoney, fmtQty, TXN_STATUS } from '../lib/format';
import DocLauncher from '../components/DocLauncher';
import { Alert, Button, Card, ConfirmModal, ErrorBox, PageHeader, Spinner, StatusBadge, Table, useLoad, useToast } from '../components/ui';

export default function IssueDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const { data: s, loading, error, reload } = useLoad(() => api.get(`/issues/${id}`), [id]);
  const [cancel, setCancel] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [doc, setDoc] = useState(false);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <>
      {isStaff(user) && <Link to="/pengeluaran" className="mb-3 inline-flex items-center gap-1 text-sm text-navy-600 hover:underline"><ArrowLeft className="h-4 w-4" /> Senarai pengeluaran</Link>}
      <PageHeader title={`Pengeluaran ${s.issue_no}`} subtitle={`Tarikh ${fmtDate(s.issue_date)}`} icon={PackageMinus}
        actions={<>
          {s.request_id && <Button variant="secondary" icon={FileText} onClick={() => setDoc(true)}>KEW.PS-8</Button>}
          {isCoord(user) && s.status === 'DRAF' && <Button variant="success" icon={CheckCircle2} onClick={() => setConfirm(true)}>Sahkan Pengeluaran</Button>}
          {isCoord(user) && s.status !== 'DIBATALKAN' && !s.received_confirmed_at && <Button variant="danger" icon={XCircle} onClick={() => setCancel(true)}>Batalkan</Button>}
        </>} />
      {s.status === 'DRAF' && <Alert type="warn" className="mb-4">Pengeluaran ini masih DRAF — baki stok belum ditolak.</Alert>}
      {s.status === 'DIBATALKAN' && <Alert type="error" className="mb-4">Dibatalkan pada {fmtDateTime(s.cancelled_at)}. Sebab: {s.cancel_reason}</Alert>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Maklumat">
          <dl className="space-y-2.5 text-sm">
            {[['Status', <StatusBadge key="s" map={TXN_STATUS} value={s.status} />], ['Permohonan', s.request_id ? <Link key="l" className="text-navy-600 hover:underline" to={`/permohonan/${s.request_id}`}>{s.request_no}</Link> : 'Pengeluaran terus'], ['No. BPSI', s.bpsi_no], ['Penerima', s.recipient_name], ['Pemohon', s.requester_name], ['Jawatan', s.requester_position], ['Unit/Jabatan', s.department_name], ['Pegawai stor', s.store_officer_name], ['Catatan', s.notes], ['Pengesahan terima', s.received_confirmed_at ? fmtDateTime(s.received_confirmed_at) : 'Belum']].map(([k, v]) => (
              <div key={k} className="grid grid-cols-5 gap-2"><dt className="col-span-2 text-slate-500">{k}</dt><dd className="col-span-3 font-medium">{v || '-'}</dd></div>
            ))}
          </dl>
        </Card>
        <Card title="Senarai Stok" className="lg:col-span-2" bodyClass="p-0">
          <Table rows={s.items} columns={[
            { key: 'stock_code', label: 'Kod' },
            { key: 'name', label: 'Stok' },
            { key: 'qty', label: 'Kuantiti', align: 'right', render: (x) => `${fmtQty(x.qty)} ${x.unit}` },
            ...(isStaff(user) ? [{ key: 'unit_cost', label: 'Kos Seunit', align: 'right', render: (x) => fmtMoney(x.unit_cost) }, { key: 'total_cost', label: 'Nilai (RM)', align: 'right', render: (x) => fmtMoney(x.total_cost) }] : []),
          ]} />
          {isStaff(user) && <div className="border-t px-4 py-3 text-right text-sm">Jumlah: <b className="text-lg text-navy-800">RM {fmtMoney(s.total_value)}</b></div>}
        </Card>
      </div>
      {s.request_id && <DocLauncher open={doc} onClose={() => setDoc(false)} title={`KEW.PS-8 ${s.request_no}`} url={`/documents/kewps8/${s.request_id}`} />}
      <ConfirmModal open={confirm} onClose={() => setConfirm(false)} title="Sahkan pengeluaran?" confirmText="Sahkan" variant="success"
        message="Baki stok akan ditolak. Pemohon akan dimaklumkan untuk mengesahkan penerimaan."
        onConfirm={async () => { try { await api.post(`/issues/${s.id}/confirm`); toast.success('Pengeluaran disahkan'); setConfirm(false); reload(); } catch (e) { toast.error(e.message); } }} />
      <ConfirmModal open={cancel} onClose={() => setCancel(false)} title="Batalkan pengeluaran" variant="danger" confirmText="Batalkan Pengeluaran"
        message="Kuantiti akan dikembalikan ke baki stok melalui transaksi pelarasan. Rekod asal kekal untuk audit."
        reasonLabel="Sebab pembatalan" reasonRequired
        onConfirm={async ({ reason }) => { try { await api.post(`/issues/${s.id}/cancel`, { reason }); toast.success('Pengeluaran dibatalkan'); setCancel(false); reload(); } catch (e) { toast.error(e.message); } }} />
    </>
  );
}

import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, FileText, Paperclip, XCircle, PackagePlus } from 'lucide-react';
import { api, download } from '../lib/api';
import { isCoord, useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime, fmtMoney, fmtQty, TXN_STATUS } from '../lib/format';
import DocLauncher from '../components/DocLauncher';
import { Alert, Button, Card, ConfirmModal, ErrorBox, PageHeader, Spinner, StatusBadge, Table, useLoad, useToast } from '../components/ui';

export default function ReceiptDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const { data: r, loading, error, reload } = useLoad(() => api.get(`/receipts/${id}`), [id]);
  const [doc, setDoc] = useState(false);
  const [cancel, setCancel] = useState(false);
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <>
      <Link to="/penerimaan" className="mb-3 inline-flex items-center gap-1 text-sm text-navy-600 hover:underline"><ArrowLeft className="h-4 w-4" /> Senarai penerimaan</Link>
      <PageHeader title={`Penerimaan ${r.receipt_no}`} subtitle={`Tarikh ${fmtDate(r.receipt_date)}`} icon={PackagePlus}
        actions={<>
          <Button variant="secondary" icon={FileText} onClick={() => setDoc(true)}>KEW.PS-1</Button>
          {isCoord(user) && r.status === 'DISAHKAN' && <Button variant="danger" icon={XCircle} onClick={() => setCancel(true)}>Batalkan</Button>}
        </>} />
      {r.status === 'DIBATALKAN' && <Alert type="error" className="mb-4">Dibatalkan pada {fmtDateTime(r.cancelled_at)}. Sebab: {r.cancel_reason}</Alert>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Maklumat">
          <dl className="space-y-2.5 text-sm">
            {[['Status', <StatusBadge key="s" map={TXN_STATUS} value={r.status} />], ['Pembekal', r.supplier_name], ['Jenis', r.receipt_type], ['No. nota pesanan', r.order_no], ['Tarikh pesanan', fmtDate(r.order_date)], ['No. nota hantaran', r.delivery_no], ['Pengangkutan', r.transport_info], ['Pegawai stor', r.store_officer_name], ['Catatan', r.notes], ['Direkod oleh', `${r.created_by_name} · ${fmtDateTime(r.created_at)}`]].map(([k, v]) => (
              <div key={k} className="grid grid-cols-5 gap-2"><dt className="col-span-2 text-slate-500">{k}</dt><dd className="col-span-3 font-medium">{v || '-'}</dd></div>
            ))}
          </dl>
          {r.attachments.length > 0 && (
            <div className="mt-4 border-t pt-3">
              <p className="mb-2 text-sm font-semibold">Lampiran</p>
              {r.attachments.map((a) => (
                <button key={a.id} type="button" className="flex items-center gap-2 py-1 text-sm text-navy-600 hover:underline" onClick={() => download(`/receipts/${r.id}/attachments/${a.id}`, a.file_name).catch((e) => toast.error(e.message))}>
                  <Paperclip className="h-4 w-4" />{a.file_name}
                </button>
              ))}
            </div>
          )}
        </Card>
        <Card title="Senarai Stok" className="lg:col-span-2" bodyClass="p-0">
          <Table rows={r.items} columns={[
            { key: 'stock_code', label: 'Kod' },
            { key: 'name', label: 'Stok', render: (x) => <Link className="text-navy-700 hover:underline" to={`/stok/${x.item_id}`}>{x.name}</Link> },
            { key: 'qty', label: 'Kuantiti', align: 'right', render: (x) => `${fmtQty(x.qty)} ${x.unit}` },
            { key: 'unit_price', label: 'Harga Seunit', align: 'right', render: (x) => fmtMoney(x.unit_price) },
            { key: 'total_price', label: 'Jumlah (RM)', align: 'right', render: (x) => fmtMoney(x.total_price) },
          ]} />
          <div className="border-t px-4 py-3 text-right text-sm">Jumlah: <b className="text-lg text-navy-800">RM {fmtMoney(r.total_value)}</b></div>
        </Card>
      </div>
      <DocLauncher open={doc} onClose={() => setDoc(false)} title={`KEW.PS-1 ${r.receipt_no}`} url={`/documents/kewps1/${r.id}`} />
      <ConfirmModal open={cancel} onClose={() => setCancel(false)} title="Batalkan penerimaan" variant="danger" confirmText="Batalkan Penerimaan"
        message="Transaksi pelarasan akan dijana untuk menolak semula kuantiti daripada baki. Rekod asal kekal untuk tujuan audit. Pembatalan tidak dibenarkan jika stok telah dikeluarkan."
        reasonLabel="Sebab pembatalan" reasonRequired
        onConfirm={async ({ reason }) => {
          try { const x = await api.post(`/receipts/${r.id}/cancel`, { reason }); toast.success(`Dibatalkan. No. pelarasan ${x.adjustment_no}`); setCancel(false); reload(); } catch (e) { toast.error(e.message); }
        }} />
    </>
  );
}

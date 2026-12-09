import { useRef, useState } from 'react';
import { SlidersHorizontal, Plus } from 'lucide-react';
import { api, newKey } from '../lib/api';
import { isCoord, useAuth } from '../lib/auth';
import { fmtDate, fmtMoney, fmtQty, todayStr } from '../lib/format';
import ItemSelect from '../components/ItemSelect';
import { Alert, Badge, Button, Card, ErrorBox, Field, Modal, PageHeader, Spinner, Table, useLoad, useToast } from '../components/ui';

const TYPE = { TAMBAH: ['Tambah', 'green'], KURANG: ['Kurang', 'orange'], PEMBATALAN_TERIMAAN: ['Batal Terimaan', 'red'], PEMBATALAN_KELUARAN: ['Batal Keluaran', 'red'] };

export default function Adjustments() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => api.get('/adjustments'), []);
  const items = useLoad(() => api.get('/items?status=AKTIF'), []);
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const key = useRef(newKey());
  const it = (items.data || []).find((x) => String(x.id) === String(f.item_id));
  const start = () => { setF({ adj_type: 'KURANG', adjustment_date: todayStr(), item_id: '', qty: '', unit_cost: '', reason: '' }); setErr(''); key.current = newKey(); setOpen(true); };
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.post('/adjustments', { ...f, idempotency_key: key.current });
      toast.success(`Pelarasan ${r.adjustment_no} direkodkan`);
      setOpen(false); reload(); items.reload();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Pelarasan Stok" subtitle="Pembetulan baki melalui transaksi pelarasan yang direkodkan (cth. hasil verifikasi, kerosakan, pembatalan)" icon={SlidersHorizontal}
        actions={isCoord(user) && <Button icon={Plus} onClick={start}>Pelarasan Baharu</Button>} />
      <Card bodyClass="p-0">
        {error ? <ErrorBox error={error} onRetry={reload} /> : loading ? <Spinner /> : (
          <Table rows={data} empty="Tiada rekod pelarasan" columns={[
            { key: 'adjustment_no', label: 'No. Pelarasan', className: 'font-medium' },
            { key: 'adjustment_date', label: 'Tarikh', render: (r) => fmtDate(r.adjustment_date) },
            { key: 'adj_type', label: 'Jenis', render: (r) => <Badge color={TYPE[r.adj_type]?.[1]}>{TYPE[r.adj_type]?.[0] || r.adj_type}</Badge> },
            { key: 'item_name', label: 'Stok / Rujukan', render: (r) => r.item_name ? `${r.stock_code} — ${r.item_name}` : r.ref_doc_no },
            { key: 'qty', label: 'Kuantiti', align: 'right', render: (r) => (r.qty ? `${fmtQty(r.qty)} ${r.unit}` : '-') },
            { key: 'unit_cost', label: 'Kos Seunit', align: 'right', render: (r) => (r.unit_cost !== null ? fmtMoney(r.unit_cost) : '-') },
            { key: 'reason', label: 'Sebab', className: 'max-w-xs' },
            { key: 'created_by_name', label: 'Oleh' },
          ]} />
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Pelarasan Stok Baharu"
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Batal</Button><Button loading={busy} onClick={save}>Rekod Pelarasan</Button></>}>
        <div className="space-y-4">
          {err && <Alert type="error">{err}</Alert>}
          <Alert type="info">Pelarasan dicatat dalam kad stok dan audit log. Ia tidak memadam transaksi sedia ada.</Alert>
          <Field label="Stok" required><ItemSelect items={items.data || []} value={f.item_id} onChange={(x) => setF({ ...f, item_id: x.id })} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Jenis pelarasan" required>
              <select className="input" value={f.adj_type} onChange={(e) => setF({ ...f, adj_type: e.target.value })}><option value="KURANG">Kurang (−)</option><option value="TAMBAH">Tambah (+)</option></select>
            </Field>
            <Field label="Tarikh"><input type="date" className="input" max={todayStr()} value={f.adjustment_date} onChange={(e) => setF({ ...f, adjustment_date: e.target.value })} /></Field>
            <Field label="Kuantiti" required hint={it ? `Baki semasa: ${fmtQty(it.current_qty)} ${it.unit}` : ''}><input type="number" min="0" step="any" className="input" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></Field>
            {f.adj_type === 'TAMBAH' && <Field label="Harga seunit (RM)" required><input type="number" min="0" step="0.01" className="input" value={f.unit_cost} onChange={(e) => setF({ ...f, unit_cost: e.target.value })} /></Field>}
          </div>
          <Field label="Sebab pelarasan" required><textarea className="input" rows={3} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        </div>
      </Modal>
    </>
  );
}

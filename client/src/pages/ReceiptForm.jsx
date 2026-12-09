import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PackagePlus, Plus, Trash2, Save } from 'lucide-react';
import { api, newKey } from '../lib/api';
import { fmtMoney, todayStr } from '../lib/format';
import { useMaster } from '../lib/master';
import { useAuth } from '../lib/auth';
import ItemSelect from '../components/ItemSelect';
import { Alert, Button, Card, ConfirmModal, Field, PageHeader, useLoad, useToast } from '../components/ui';

const line = () => ({ key: Math.random(), item_id: '', qty: '', unit_price: '', notes: '' });

export default function ReceiptForm() {
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const m = useMaster(['suppliers', 'lookups']);
  const items = useLoad(() => api.get('/items?status=AKTIF'), []);
  const [h, setH] = useState({ receipt_date: todayStr(), order_no: '', order_date: '', delivery_no: '', receipt_type: '', transport_info: '', supplier_id: '', notes: '' });
  const [lines, setLines] = useState([line()]);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const key = useRef(newKey());
  const fileRef = useRef(null);
  const total = useMemo(() => lines.reduce((s, l) => s + (Number(l.qty) || 0) * (Number(l.unit_price) || 0), 0), [lines]);
  const setLine = (i, patch) => setLines(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const set = (k) => (e) => setH({ ...h, [k]: e.target.value });

  const validate = () => {
    if (!h.receipt_date) return 'Tarikh penerimaan wajib diisi';
    const valid = lines.filter((l) => l.item_id);
    if (!valid.length) return 'Sila pilih sekurang-kurangnya satu stok';
    for (const l of valid) {
      if (!(Number(l.qty) > 0)) return 'Kuantiti diterima mesti melebihi 0';
      if (l.unit_price === '' || Number(l.unit_price) < 0) return 'Harga seunit wajib diisi';
    }
    return '';
  };
  const submit = async () => {
    const fd = new FormData();
    Object.entries(h).forEach(([k, v]) => fd.append(k, v));
    fd.append('store_officer_id', user.id);
    fd.append('idempotency_key', key.current);
    fd.append('items', JSON.stringify(lines.filter((l) => l.item_id).map(({ item_id, qty, unit_price, notes }) => ({ item_id, qty, unit_price, notes }))));
    for (const f of fileRef.current?.files || []) fd.append('attachments', f);
    try {
      const r = await api.upload('/receipts', fd);
      toast.success(`Penerimaan ${r.receipt_no} disahkan. Baki stok dikemas kini.`);
      nav(`/penerimaan/${r.id}`);
    } catch (e) { setErr(e.message); setConfirm(false); }
  };

  return (
    <>
      <PageHeader title="Rekod Penerimaan Stok" subtitle="Baki stok akan bertambah sebaik sahaja penerimaan disahkan" icon={PackagePlus} />
      {err && <Alert type="error" className="mb-4">{err}</Alert>}
      <div className="space-y-6">
        <Card title="Maklumat Penerimaan">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Tarikh penerimaan" required><input type="date" className="input" max={todayStr()} value={h.receipt_date} onChange={set('receipt_date')} /></Field>
            <Field label="Jenis penerimaan">
              <select className="input" value={h.receipt_type} onChange={set('receipt_type')}><option value="">— Pilih —</option>{m.lookups.JENIS_TERIMAAN.map((l) => <option key={l.id}>{l.label}</option>)}</select>
            </Field>
            <Field label="Nama pembekal" className="lg:col-span-2">
              <select className="input" value={h.supplier_id} onChange={set('supplier_id')}><option value="">— Pilih pembekal —</option>{m.suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
            </Field>
            <Field label="No. nota pesanan"><input className="input" value={h.order_no} onChange={set('order_no')} /></Field>
            <Field label="Tarikh nota pesanan"><input type="date" className="input" value={h.order_date} onChange={set('order_date')} /></Field>
            <Field label="No. nota hantaran"><input className="input" value={h.delivery_no} onChange={set('delivery_no')} /></Field>
            <Field label="Pegawai stor"><input className="input" disabled value={user.full_name} /></Field>
            <Field label="Maklumat pengangkutan" className="sm:col-span-2"><input className="input" placeholder="Cth: Lori syarikat, No. kenderaan..." value={h.transport_info} onChange={set('transport_info')} /></Field>
            <Field label="Catatan" className="sm:col-span-2"><input className="input" value={h.notes} onChange={set('notes')} /></Field>
          </div>
        </Card>
        <Card title="Senarai Stok Diterima" bodyClass="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead><tr><th className="th w-10">#</th><th className="th min-w-[280px]">Stok</th><th className="th w-32">Kuantiti</th><th className="th w-36">Harga Seunit (RM)</th><th className="th w-36 text-right">Jumlah (RM)</th><th className="th">Catatan</th><th className="th w-12" /></tr></thead>
              <tbody className="divide-y">
                {lines.map((l, i) => {
                  const it = (items.data || []).find((x) => String(x.id) === String(l.item_id));
                  return (
                    <tr key={l.key}>
                      <td className="td text-slate-500">{i + 1}</td>
                      <td className="td"><ItemSelect items={items.data || []} value={l.item_id} exclude={lines.map((x) => Number(x.item_id))} onChange={(x) => setLine(i, { item_id: x.id })} /></td>
                      <td className="td"><div className="flex items-center gap-1"><input type="number" min="0" step="any" className="input" value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} /><span className="text-xs text-slate-500">{it?.unit}</span></div></td>
                      <td className="td"><input type="number" min="0" step="0.01" className="input" value={l.unit_price} onChange={(e) => setLine(i, { unit_price: e.target.value })} /></td>
                      <td className="td text-right font-medium tabular-nums">{fmtMoney((Number(l.qty) || 0) * (Number(l.unit_price) || 0))}</td>
                      <td className="td"><input className="input" value={l.notes} onChange={(e) => setLine(i, { notes: e.target.value })} /></td>
                      <td className="td"><button type="button" aria-label="Buang" className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [line()])}><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3">
            <Button variant="light" icon={Plus} onClick={() => setLines([...lines, line()])}>Tambah Stok</Button>
            <p className="text-sm">Jumlah keseluruhan: <span className="text-lg font-bold text-navy-800">RM {fmtMoney(total)}</span></p>
          </div>
        </Card>
        <Card title="Lampiran Dokumen Sokongan">
          <input ref={fileRef} type="file" multiple accept=".pdf,.png,.jpg,.jpeg,.xlsx,.docx" className="block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-sky-100 file:px-4 file:py-2 file:text-navy-700" />
          <p className="mt-2 text-xs text-slate-500">PDF, imej, Excel atau Word. Maksimum 5 fail.</p>
        </Card>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => nav('/penerimaan')}>Batal</Button>
          <Button size="lg" icon={Save} onClick={() => { const v = validate(); if (v) setErr(v); else { setErr(''); setConfirm(true); } }}>Sahkan Penerimaan</Button>
        </div>
      </div>
      <ConfirmModal open={confirm} onClose={() => setConfirm(false)} onConfirm={submit} title="Sahkan penerimaan stok?" confirmText="Ya, sahkan"
        message={<div className="space-y-2"><p>{lines.filter((l) => l.item_id).length} jenis stok bernilai <b>RM {fmtMoney(total)}</b> akan ditambah ke baki stor.</p><p className="text-xs">Transaksi yang disahkan tidak boleh dipadam. Pembetulan hanya melalui pembatalan/pelarasan yang direkodkan.</p></div>} />
    </>
  );
}

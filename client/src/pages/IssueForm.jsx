import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PackageMinus, Plus, Trash2, Save } from 'lucide-react';
import { api, newKey } from '../lib/api';
import { fmtQty, todayStr } from '../lib/format';
import { useAuth } from '../lib/auth';
import { useMaster } from '../lib/master';
import ItemSelect from '../components/ItemSelect';
import { Alert, Button, Card, ConfirmModal, Field, PageHeader, useLoad, useToast } from '../components/ui';

const line = () => ({ key: Math.random(), item_id: '', qty: '', notes: '' });

export default function IssueForm() {
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const m = useMaster(['departments']);
  const items = useLoad(() => api.get('/items?status=AKTIF'), []);
  const [h, setH] = useState({ issue_date: todayStr(), recipient_name: '', requester_name: '', requester_position: '', department_name: '', bpsi_no: '', notes: '' });
  const [lines, setLines] = useState([line()]);
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const key = useRef(newKey());
  const set = (k) => (e) => setH({ ...h, [k]: e.target.value });
  const setLine = (i, p) => setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const find = (id) => (items.data || []).find((x) => String(x.id) === String(id));

  const validate = () => {
    if (!h.recipient_name.trim()) return 'Nama penerima wajib diisi';
    const v = lines.filter((l) => l.item_id);
    if (!v.length) return 'Sila pilih sekurang-kurangnya satu stok';
    for (const l of v) {
      const it = find(l.item_id);
      if (!(Number(l.qty) > 0)) return 'Kuantiti mesti melebihi 0';
      if (Number(l.qty) > it.current_qty) return `Kuantiti "${it.name}" melebihi baki tersedia (${fmtQty(it.current_qty)} ${it.unit})`;
    }
    return '';
  };
  const submit = async () => {
    try {
      const r = await api.post('/issues', { ...h, store_officer_id: user.id, idempotency_key: key.current, items: lines.filter((l) => l.item_id).map(({ item_id, qty, notes }) => ({ item_id, qty, notes })) });
      toast.success(`Pengeluaran ${r.issue_no} disahkan. Baki stok dikemas kini.`);
      nav(`/pengeluaran/${r.id}`);
    } catch (e) { setErr(e.message); setConfirm(false); items.reload(); }
  };
  return (
    <>
      <PageHeader title="Pengeluaran Stok Terus" subtitle="Untuk pengeluaran tanpa permohonan dalam talian (cth. permohonan bertulis/BPSI manual)" icon={PackageMinus} />
      {err && <Alert type="error" className="mb-4">{err}</Alert>}
      <div className="space-y-6">
        <Card title="Maklumat Pengeluaran">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Tarikh pengeluaran" required><input type="date" className="input" max={todayStr()} value={h.issue_date} onChange={set('issue_date')} /></Field>
            <Field label="No. BPSI"><input className="input" value={h.bpsi_no} onChange={set('bpsi_no')} /></Field>
            <Field label="Nama penerima" required><input className="input" value={h.recipient_name} onChange={set('recipient_name')} /></Field>
            <Field label="Unit/Jabatan">
              <input className="input" list="deps" value={h.department_name} onChange={set('department_name')} />
              <datalist id="deps">{m.departments.map((d) => <option key={d.id} value={d.name} />)}</datalist>
            </Field>
            <Field label="Nama pemohon"><input className="input" value={h.requester_name} onChange={set('requester_name')} /></Field>
            <Field label="Jawatan pemohon"><input className="input" value={h.requester_position} onChange={set('requester_position')} /></Field>
            <Field label="Pegawai stor"><input className="input" disabled value={user.full_name} /></Field>
            <Field label="Catatan"><input className="input" value={h.notes} onChange={set('notes')} /></Field>
          </div>
        </Card>
        <Card title="Stok Dikeluarkan" bodyClass="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead><tr><th className="th w-10">#</th><th className="th min-w-[280px]">Stok</th><th className="th w-32 text-right">Baki Tersedia</th><th className="th w-36">Kuantiti</th><th className="th">Catatan</th><th className="th w-12" /></tr></thead>
              <tbody className="divide-y">
                {lines.map((l, i) => {
                  const it = find(l.item_id);
                  const over = it && Number(l.qty) > it.current_qty;
                  return (
                    <tr key={l.key}>
                      <td className="td text-slate-500">{i + 1}</td>
                      <td className="td"><ItemSelect items={items.data || []} value={l.item_id} exclude={lines.map((x) => Number(x.item_id))} onChange={(x) => setLine(i, { item_id: x.id })} /></td>
                      <td className="td text-right tabular-nums">{it ? `${fmtQty(it.current_qty)} ${it.unit}` : '-'}</td>
                      <td className="td"><input type="number" min="0" step="any" className={`input ${over ? 'border-red-400 ring-2 ring-red-100' : ''}`} value={l.qty} onChange={(e) => setLine(i, { qty: e.target.value })} />{over && <p className="mt-1 text-xs text-red-600">Melebihi baki</p>}</td>
                      <td className="td"><input className="input" value={l.notes} onChange={(e) => setLine(i, { notes: e.target.value })} /></td>
                      <td className="td"><button type="button" aria-label="Buang" className="rounded p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => setLines(lines.length > 1 ? lines.filter((_, j) => j !== i) : [line()])}><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="border-t px-4 py-3"><Button variant="light" icon={Plus} onClick={() => setLines([...lines, line()])}>Tambah Stok</Button></div>
        </Card>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => nav('/pengeluaran')}>Batal</Button>
          <Button size="lg" icon={Save} onClick={() => { const v = validate(); if (v) setErr(v); else { setErr(''); setConfirm(true); } }}>Sahkan Pengeluaran</Button>
        </div>
      </div>
      <ConfirmModal open={confirm} onClose={() => setConfirm(false)} onConfirm={submit} title="Sahkan pengeluaran stok?" confirmText="Ya, keluarkan"
        message="Baki stok akan ditolak serta-merta. Sistem akan menolak pengeluaran jika baki tidak mencukupi pada masa pengesahan." />
    </>
  );
}

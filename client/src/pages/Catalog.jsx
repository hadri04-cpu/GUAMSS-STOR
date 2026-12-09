import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Boxes, Search, ShoppingCart, Plus, Minus, Trash2, Send, Save } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtQty, todayStr } from '../lib/format';
import { useMaster } from '../lib/master';
import { Alert, Badge, Button, Card, ConfirmModal, Empty, ErrorBox, Field, PageHeader, Spinner, useLoad, useToast } from '../components/ui';

export default function Catalog() {
  const nav = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const m = useMaster(['categories']);
  const { data, loading, error, reload } = useLoad(() => api.get('/items'), []);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [cart, setCart] = useState([]);
  const [purpose, setPurpose] = useState('');
  const [notes, setNotes] = useState('');
  const [dept, setDept] = useState(user.department_name || '');
  const [err, setErr] = useState('');
  const [confirm, setConfirm] = useState(false);
  const list = useMemo(() => (data || []).filter((i) => (!cat || String(i.category_id) === cat)
    && (!q || i.name.toLowerCase().includes(q.toLowerCase()) || i.stock_code.toLowerCase().includes(q.toLowerCase()))), [data, q, cat]);
  const inCart = (id) => cart.find((c) => c.item.id === id);
  const add = (item) => setCart(inCart(item.id) ? cart : [...cart, { item, qty: 1, notes: '' }]);
  const setQty = (id, qty) => setCart(cart.map((c) => (c.item.id === id ? { ...c, qty } : c)));

  const save = async (submit) => {
    setErr('');
    if (!cart.length) return setErr('Sila pilih sekurang-kurangnya satu stok');
    if (cart.some((c) => !(Number(c.qty) > 0))) return setErr('Kuantiti dipohon mesti melebihi 0');
    if (submit && !purpose.trim()) return setErr('Sila nyatakan tujuan penggunaan');
    try {
      const r = await api.post('/requests', { submit, purpose, notes, department_name: dept, items: cart.map((c) => ({ item_id: c.item.id, qty_requested: c.qty, notes: c.notes })) });
      toast.success(submit ? `Permohonan ${r.request_no} dihantar kepada Penyelaras Stor` : 'Draf permohonan disimpan');
      nav(`/permohonan/${r.id}`);
    } catch (e) { setErr(e.message); setConfirm(false); }
  };

  return (
    <>
      <PageHeader title="Katalog & Permohonan Stok" subtitle="Pilih stok yang diperlukan, kemudian hantar permohonan kepada Penyelaras Stor" icon={Boxes} />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3" bodyClass="p-0">
          <div className="grid gap-3 border-b p-4 sm:grid-cols-3">
            <div className="relative sm:col-span-2"><Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input className="input pl-9" placeholder="Cari stok..." value={q} onChange={(e) => setQ(e.target.value)} /></div>
            <select className="input" value={cat} onChange={(e) => setCat(e.target.value)}><option value="">Semua kategori</option>{m.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          </div>
          {error ? <ErrorBox error={error} onRetry={reload} /> : loading ? <Spinner /> : list.length === 0 ? <Empty title="Tiada stok dijumpai" /> : (
            <ul className="divide-y divide-slate-100">
              {list.map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-slate-800">{i.name}</p>
                    <p className="text-xs text-slate-500">{i.stock_code} · {i.category_name} · Unit: {i.unit}</p>
                  </div>
                  {i.current_qty > 0 ? <Badge color="green">Ada stok</Badge> : <Badge color="red">Habis</Badge>}
                  <Button size="sm" variant={inCart(i.id) ? 'secondary' : 'primary'} icon={inCart(i.id) ? undefined : Plus} disabled={!!inCart(i.id)} onClick={() => add(i)}>{inCart(i.id) ? 'Dipilih' : 'Pilih'}</Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="lg:col-span-2">
          <Card title={<span className="flex items-center gap-2"><ShoppingCart className="h-4 w-4" /> Permohonan Anda ({cart.length})</span>} className="lg:sticky lg:top-20">
            <div className="space-y-4">
              {err && <Alert type="error">{err}</Alert>}
              {cart.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">Pilih stok daripada katalog.</p> : (
                <ul className="space-y-3">
                  {cart.map((c) => (
                    <li key={c.item.id} className="rounded-lg border border-slate-200 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div><p className="text-sm font-medium">{c.item.name}</p><p className="text-xs text-slate-500">{c.item.stock_code}</p></div>
                        <button type="button" aria-label="Buang" onClick={() => setCart(cart.filter((x) => x.item.id !== c.item.id))} className="rounded p-1 text-slate-400 hover:text-red-600"><Trash2 className="h-4 w-4" /></button>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <button type="button" aria-label="Kurang" className="rounded-lg border p-1.5 hover:bg-slate-50" onClick={() => setQty(c.item.id, Math.max(1, Number(c.qty) - 1))}><Minus className="h-4 w-4" /></button>
                        <input type="number" min="1" step="any" className="input w-24 text-center" value={c.qty} onChange={(e) => setQty(c.item.id, e.target.value)} aria-label="Kuantiti" />
                        <button type="button" aria-label="Tambah" className="rounded-lg border p-1.5 hover:bg-slate-50" onClick={() => setQty(c.item.id, Number(c.qty) + 1)}><Plus className="h-4 w-4" /></button>
                        <span className="text-sm text-slate-500">{c.item.unit}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="grid grid-cols-2 gap-3 text-sm">
                <Field label="Nama pemohon"><input className="input" disabled value={user.full_name} /></Field>
                <Field label="ID pengguna"><input className="input" disabled value={user.username} /></Field>
                <Field label="Jawatan"><input className="input" disabled value={user.position || '-'} /></Field>
                <Field label="Tarikh"><input className="input" disabled value={todayStr().split('-').reverse().join('/')} /></Field>
              </div>
              <Field label="Jabatan / Unit"><input className="input" value={dept} onChange={(e) => setDept(e.target.value)} /></Field>
              <Field label="Tujuan penggunaan" required><textarea className="input" rows={2} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="Cth: Kegunaan kelas 4 Sains untuk peperiksaan" /></Field>
              <Field label="Catatan"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" icon={Save} onClick={() => save(false)} disabled={!cart.length}>Simpan Draf</Button>
                <Button icon={Send} disabled={!cart.length} onClick={() => { if (!purpose.trim()) setErr('Sila nyatakan tujuan penggunaan'); else setConfirm(true); }}>Hantar Permohonan</Button>
              </div>
              <p className="text-xs text-slate-500">Nota: Ketersediaan stok dipaparkan sebagai rujukan. Kuantiti sebenar ditentukan oleh Penyelaras Stor semasa kelulusan.</p>
            </div>
          </Card>
        </div>
      </div>
      <ConfirmModal open={confirm} onClose={() => setConfirm(false)} onConfirm={() => save(true)} title="Hantar permohonan?" confirmText="Hantar"
        message={<ul className="list-disc pl-5">{cart.map((c) => <li key={c.item.id}>{c.item.name} — {fmtQty(c.qty)} {c.item.unit}</li>)}</ul>} />
    </>
  );
}

import { useState } from 'react';
import { Users, Plus, Pencil, KeyRound, Power, Search } from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime, ROLE_LABEL } from '../lib/format';
import { useMaster } from '../lib/master';
import { Alert, Badge, Button, Card, ConfirmModal, ErrorBox, Field, Modal, PageHeader, Spinner, Table, useLoad, useToast } from '../components/ui';

export default function UsersPage() {
  const { user: me } = useAuth();
  const toast = useToast();
  const m = useMaster(['departments']);
  const roles = useLoad(() => api.get('/users/roles'), []);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const qs = new URLSearchParams(Object.entries({ q, role }).filter(([, v]) => v)).toString();
  const { data, loading, error, reload } = useLoad(() => api.get(`/users?${qs}`), [qs]);
  const [edit, setEdit] = useState(null);
  const [reset, setReset] = useState(null);
  const [toggle, setToggle] = useState(null);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true); setErr('');
    try {
      if (edit.id) await api.put(`/users/${edit.id}`, edit); else await api.post('/users', edit);
      toast.success(edit.id ? 'Pengguna dikemas kini' : 'Pengguna baharu ditambah'); setEdit(null); reload();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <>
      <PageHeader title="Pengurusan Pengguna" subtitle="Akaun individu Admin, Penyelaras Stor, Guru dan AKP" icon={Users}
        actions={<Button icon={Plus} onClick={() => { setErr(''); setEdit({ staff_category: 'GURU', role_id: roles.data?.find((r) => r.code === 'PENGGUNA')?.id }); }}>Tambah Pengguna</Button>} />
      <Card bodyClass="p-0">
        <div className="grid gap-3 border-b p-4 sm:grid-cols-3">
          <div className="relative sm:col-span-2"><Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" /><input className="input pl-9" placeholder="Cari nama atau ID pengguna" value={q} onChange={(e) => setQ(e.target.value)} /></div>
          <select className="input" value={role} onChange={(e) => setRole(e.target.value)}><option value="">Semua peranan</option>{Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </div>
        {error ? <ErrorBox error={error} /> : loading ? <Spinner /> : (
          <Table rows={data} columns={[
            { key: 'username', label: 'ID Pengguna', className: 'font-mono text-xs' },
            { key: 'full_name', label: 'Nama', render: (r) => <div><p className="font-medium">{r.full_name}</p><p className="text-xs text-slate-500">{r.position || '-'}</p></div> },
            { key: 'role', label: 'Peranan', render: (r) => <Badge color={r.role === 'ADMIN' ? 'indigo' : r.role === 'PENYELARAS' ? 'sky' : 'slate'}>{ROLE_LABEL[r.role]}</Badge> },
            { key: 'department_name', label: 'Jabatan/Unit' },
            { key: 'last_login_at', label: 'Log masuk terakhir', render: (r) => fmtDateTime(r.last_login_at) },
            { key: 'is_active', label: 'Status', render: (r) => (r.is_active ? <Badge color="green">Aktif</Badge> : <Badge color="gray">Tidak aktif</Badge>) },
            { key: 'a', label: '', align: 'right', render: (r) => (
              <div className="flex justify-end gap-1">
                <button type="button" title="Kemaskini" className="rounded p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => { setErr(''); setEdit(r); }}><Pencil className="h-4 w-4" /></button>
                <button type="button" title="Set semula kata laluan" className="rounded p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => { setPw(''); setReset(r); }}><KeyRound className="h-4 w-4" /></button>
                {r.id !== me.id && <button type="button" title={r.is_active ? 'Nyahaktif' : 'Aktifkan'} className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600" onClick={() => setToggle(r)}><Power className="h-4 w-4" /></button>}
              </div>) },
          ]} />
        )}
      </Card>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Kemaskini Pengguna' : 'Tambah Pengguna'} size="lg"
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
        {edit && (
          <div className="space-y-4">
            {err && <Alert type="error">{err}</Alert>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="ID pengguna" required hint="Huruf kecil, nombor, titik atau sengkang"><input className="input" disabled={!!edit.id} value={edit.username || ''} onChange={(e) => setEdit({ ...edit, username: e.target.value.toLowerCase() })} /></Field>
              {!edit.id && <Field label="Kata laluan sementara" required hint="Pengguna wajib menukar semasa log masuk pertama"><input type="text" className="input" value={edit.password || ''} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></Field>}
              <Field label="Nama penuh" required><input className="input" value={edit.full_name || ''} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></Field>
              <Field label="Jawatan"><input className="input" value={edit.position || ''} onChange={(e) => setEdit({ ...edit, position: e.target.value })} /></Field>
              <Field label="Peranan" required>
                <select className="input" value={edit.role_id || ''} onChange={(e) => setEdit({ ...edit, role_id: Number(e.target.value) })}>{(roles.data || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>
              </Field>
              <Field label="Kategori staf"><select className="input" value={edit.staff_category || ''} onChange={(e) => setEdit({ ...edit, staff_category: e.target.value })}><option value="GURU">Guru</option><option value="AKP">AKP</option><option value="LAIN">Lain-lain</option></select></Field>
              <Field label="Jabatan/Unit"><select className="input" value={edit.department_id || ''} onChange={(e) => setEdit({ ...edit, department_id: e.target.value })}><option value="">— Tiada —</option>{m.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
              <Field label="E-mel"><input type="email" className="input" value={edit.email || ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
              <Field label="No. telefon"><input className="input" value={edit.phone || ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={!!reset} onClose={() => setReset(null)} title={`Set semula kata laluan — ${reset?.full_name}`} size="sm"
        footer={<><Button variant="secondary" onClick={() => setReset(null)}>Batal</Button><Button onClick={async () => {
          try { await api.post(`/users/${reset.id}/reset-password`, { password: pw }); toast.success('Kata laluan ditetapkan semula. Pengguna perlu menukarnya semasa log masuk.'); setReset(null); } catch (e) { toast.error(e.message); }
        }}>Set Semula</Button></>}>
        <Field label="Kata laluan sementara baharu" hint="Min 8 aksara, huruf dan nombor"><input className="input" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
      </Modal>
      <ConfirmModal open={!!toggle} onClose={() => setToggle(null)} title={toggle?.is_active ? 'Nyahaktifkan pengguna?' : 'Aktifkan pengguna?'} variant={toggle?.is_active ? 'danger' : 'primary'}
        message={toggle?.is_active ? 'Pengguna tidak boleh log masuk dan semua sesi aktif ditamatkan. Rekod sejarah kekal.' : 'Pengguna boleh log masuk semula.'}
        onConfirm={async () => { try { await api.post(`/users/${toggle.id}/status`, { is_active: !toggle.is_active }); toast.success('Status dikemas kini'); setToggle(null); reload(); } catch (e) { toast.error(e.message); } }} />
    </>
  );
}

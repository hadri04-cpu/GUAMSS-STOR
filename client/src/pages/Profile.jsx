import { useState } from 'react';
import { KeyRound, UserCircle } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { ROLE_LABEL } from '../lib/format';
import { Alert, Button, Card, Field, PageHeader, useToast } from '../components/ui';

export function ChangePasswordForm({ onDone, forced }) {
  const toast = useToast();
  const [f, setF] = useState({ current_password: '', new_password: '', confirm: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    if (f.new_password !== f.confirm) return setErr('Pengesahan kata laluan tidak sepadan');
    setBusy(true);
    try {
      await api.post('/auth/change-password', { current_password: f.current_password, new_password: f.new_password });
      toast.success('Kata laluan berjaya ditukar');
      setF({ current_password: '', new_password: '', confirm: '' });
      onDone?.();
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      {forced && <Alert type="warn">Anda perlu menukar kata laluan sementara sebelum meneruskan.</Alert>}
      {err && <Alert type="error">{err}</Alert>}
      <Field label="Kata laluan semasa" required><input type="password" className="input" autoComplete="current-password" value={f.current_password} onChange={(e) => setF({ ...f, current_password: e.target.value })} required /></Field>
      <Field label="Kata laluan baharu" required hint="Sekurang-kurangnya 8 aksara, mengandungi huruf dan nombor"><input type="password" className="input" autoComplete="new-password" value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} required /></Field>
      <Field label="Sahkan kata laluan baharu" required><input type="password" className="input" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} required /></Field>
      <Button type="submit" loading={busy} icon={KeyRound}>Tukar Kata Laluan</Button>
    </form>
  );
}

export default function Profile() {
  const { user, refresh } = useAuth();
  return (
    <>
      <PageHeader title="Profil Pengguna" icon={UserCircle} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Maklumat Akaun">
          <dl className="grid grid-cols-3 gap-y-3 text-sm">
            {[['ID Pengguna', user.username], ['Nama', user.full_name], ['Jawatan', user.position], ['Jabatan/Unit', user.department_name], ['Peranan', ROLE_LABEL[user.role]], ['E-mel', user.email]].map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd className="col-span-2 font-medium">{v || '-'}</dd></div>
            ))}
          </dl>
          <p className="mt-4 text-xs text-slate-500">Untuk mengemas kini maklumat akaun, sila hubungi Admin Sistem.</p>
        </Card>
        <Card title="Tukar Kata Laluan"><ChangePasswordForm onDone={refresh} /></Card>
      </div>
    </>
  );
}

import { useEffect, useState } from 'react';
import { LogIn, Lock, User } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { Alert, Button } from '../components/ui';

export default function Login() {
  const { login } = useAuth();
  const [form, setForm] = useState({ username: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState({});
  useEffect(() => { api.get('/settings/public').then(setInfo).catch(() => {}); }, []);
  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try { await login(form.username, form.password); } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-br from-navy-800 via-navy-700 to-sky-700 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center text-center text-white">
          {info.has_logo ? <img src="/api/settings/logo" alt="Logo sekolah" className="mb-3 h-20 w-20 rounded-xl bg-white object-contain p-1" /> : <img src="/favicon.svg" alt="" className="mb-3 h-16 w-16" />}
          <h1 className="text-3xl font-extrabold tracking-wide">GUAMSS <span className="text-sky-300">e-STOR</span></h1>
          <p className="mt-1 text-sm text-navy-100">Sistem Pengurusan Stor dan Inventori Bersepadu</p>
          <p className="text-sm font-medium text-white/90">{info.department_name || 'Sekolah Menengah Sains Gua Musang'}</p>
        </div>
        <form onSubmit={submit} className="space-y-4 rounded-2xl bg-white p-6 shadow-2xl sm:p-8">
          <h2 className="text-lg font-semibold text-navy-800">Log Masuk</h2>
          {err && <Alert type="error">{err}</Alert>}
          <label className="block">
            <span className="label">ID Pengguna</span>
            <div className="relative"><User className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input className="input pl-9" autoComplete="username" autoFocus value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} required /></div>
          </label>
          <label className="block">
            <span className="label">Kata Laluan</span>
            <div className="relative"><Lock className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <input className="input pl-9" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required /></div>
          </label>
          <Button type="submit" className="w-full" size="lg" loading={busy} icon={LogIn}>Log Masuk</Button>
          <p className="text-center text-xs text-slate-500">Terlupa kata laluan? Sila hubungi Admin Sistem untuk menetapkan semula.</p>
        </form>
      </div>
    </div>
  );
}

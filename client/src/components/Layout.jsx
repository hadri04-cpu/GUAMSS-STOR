import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Package, PackagePlus, PackageMinus, ClipboardList, ClipboardCheck, FileText, BarChart3, Bell, Settings,
  Users, ShieldCheck, DatabaseBackup, LogOut, Menu, X, KeyRound, SlidersHorizontal, ChevronDown, CalendarRange, Boxes,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { api } from '../lib/api';
import { fmtDateTime, ROLE_LABEL } from '../lib/format';
import { cx } from './ui';

const NAV = [
  { group: 'Utama', items: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN', 'PENYELARAS', 'PENGGUNA'], end: true },
  ] },
  { group: 'Permohonan', items: [
    { to: '/katalog', label: 'Katalog & Mohon Stok', icon: Boxes, roles: ['PENGGUNA', 'PENYELARAS'] },
    { to: '/permohonan-saya', label: 'Permohonan Saya', icon: ClipboardList, roles: ['PENGGUNA', 'PENYELARAS'] },
    { to: '/permohonan', label: 'Semakan Permohonan', icon: ClipboardCheck, roles: ['PENYELARAS', 'ADMIN'], badge: 'pending' },
  ] },
  { group: 'Pengurusan Stor', items: [
    { to: '/stok', label: 'Daftar Stok', icon: Package, roles: ['PENYELARAS', 'ADMIN'] },
    { to: '/penerimaan', label: 'Penerimaan Stok', icon: PackagePlus, roles: ['PENYELARAS', 'ADMIN'] },
    { to: '/pengeluaran', label: 'Pengeluaran Stok', icon: PackageMinus, roles: ['PENYELARAS', 'ADMIN'] },
    { to: '/pelarasan', label: 'Pelarasan Stok', icon: SlidersHorizontal, roles: ['PENYELARAS', 'ADMIN'] },
  ] },
  { group: 'Dokumen & Laporan', items: [
    { to: '/dokumen', label: 'Dokumen KEW.PS', icon: FileText, roles: ['PENYELARAS', 'ADMIN'] },
    { to: '/laporan', label: 'Laporan & Analisis', icon: BarChart3, roles: ['PENYELARAS', 'ADMIN'] },
  ] },
  { group: 'Pentadbiran', items: [
    { to: '/tetapan', label: 'Tetapan Stor', icon: Settings, roles: ['PENYELARAS', 'ADMIN'] },
    { to: '/tahun-kewangan', label: 'Tahun Kewangan', icon: CalendarRange, roles: ['PENYELARAS', 'ADMIN'] },
    { to: '/pengguna', label: 'Pengurusan Pengguna', icon: Users, roles: ['ADMIN'] },
    { to: '/audit', label: 'Audit Log', icon: ShieldCheck, roles: ['ADMIN'] },
    { to: '/sandaran', label: 'Sandaran Data', icon: DatabaseBackup, roles: ['ADMIN'] },
  ] },
];

function Logo({ small }) {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt="" className={small ? 'h-8 w-8' : 'h-10 w-10'} />
      <div className="leading-tight">
        <p className="text-base font-extrabold tracking-wide text-white">GUAMSS <span className="text-sky-300">e-STOR</span></p>
        {!small && <p className="text-[11px] text-navy-200">Sistem Pengurusan Stor & Inventori</p>}
      </div>
    </div>
  );
}

function Bellmenu() {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState({ items: [], unread: 0 });
  const ref = useRef(null);
  const nav = useNavigate();
  const load = () => api.get('/notifications').then(setData).catch(() => {});
  useEffect(() => {
    load();
    const t = setInterval(load, 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const openItem = async (n) => {
    if (!n.is_read) await api.post(`/notifications/${n.id}/read`).catch(() => {});
    setOpen(false);
    load();
    if (n.link) nav(n.link);
  };
  return (
    <div className="relative" ref={ref}>
      <button type="button" onClick={() => { setOpen((o) => !o); if (!open) load(); }} className="relative rounded-full p-2 text-slate-600 hover:bg-slate-100" aria-label="Notifikasi">
        <Bell className="h-5 w-5" />
        {data.unread > 0 && <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{data.unread > 99 ? '99+' : data.unread}</span>}
      </button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-[min(92vw,380px)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center justify-between border-b px-4 py-3">
            <p className="font-semibold text-navy-800">Notifikasi</p>
            {data.unread > 0 && <button className="text-xs text-navy-600 hover:underline" onClick={() => api.post('/notifications/read-all').then(load)}>Tandakan semua dibaca</button>}
          </div>
          <div className="max-h-96 overflow-y-auto">
            {data.items.length === 0 && <p className="px-4 py-8 text-center text-sm text-slate-500">Tiada notifikasi</p>}
            {data.items.map((n) => (
              <button key={n.id} type="button" onClick={() => openItem(n)} className={cx('block w-full border-b border-slate-100 px-4 py-3 text-left hover:bg-slate-50', !n.is_read && 'bg-sky-50/70')}>
                <div className="flex items-start gap-2">
                  {!n.is_read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-sky-500" />}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800">{n.title}</p>
                    {n.message && <p className="mt-0.5 text-xs text-slate-500">{n.message}</p>}
                    <p className="mt-1 text-[11px] text-slate-400">{fmtDateTime(n.created_at)}</p>
                  </div>
                </div>
              </button>
            ))}
          </div>
          <button type="button" onClick={() => { setOpen(false); nav('/notifikasi'); }} className="block w-full bg-slate-50 py-2.5 text-center text-sm font-medium text-navy-700 hover:bg-slate-100">Lihat semua</button>
        </div>
      )}
    </div>
  );
}

export default function Layout() {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenu, setUserMenu] = useState(false);
  const [pending, setPending] = useState(0);
  const loc = useLocation();
  const nav = useNavigate();
  useEffect(() => { setMobileOpen(false); setUserMenu(false); }, [loc.pathname]);
  useEffect(() => {
    if (user.role !== 'PENYELARAS') return;
    api.get('/requests?status=DIHANTAR,DALAM_SEMAKAN').then((r) => setPending(r.length)).catch(() => {});
  }, [user.role, loc.pathname]);

  const sidebar = (
    <nav className="flex h-full flex-col">
      <div className="px-5 py-5"><Logo /></div>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
        {NAV.map((g) => {
          const items = g.items.filter((i) => i.roles.includes(user.role));
          if (!items.length) return null;
          return (
            <div key={g.group}>
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-wider text-navy-300">{g.group}</p>
              <div className="space-y-0.5">
                {items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.end}
                    className={({ isActive }) => cx('flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition',
                      isActive ? 'bg-white text-navy-800 shadow-sm' : 'text-navy-100 hover:bg-navy-600/60 hover:text-white')}>
                    <i.icon className="h-[18px] w-[18px] shrink-0" />
                    <span className="flex-1">{i.label}</span>
                    {i.badge === 'pending' && pending > 0 && <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[11px] font-bold text-navy-900">{pending}</span>}
                  </NavLink>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      <div className="border-t border-navy-600 px-5 py-3 text-[11px] text-navy-300">Sekolah Menengah Sains Gua Musang</div>
    </nav>
  );

  return (
    <div className="flex h-full">
      <aside className="hidden w-64 shrink-0 bg-navy-700 lg:block no-print">{sidebar}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden no-print">
          <div className="w-72 bg-navy-700 shadow-xl">{sidebar}</div>
          <button type="button" className="flex-1 bg-slate-900/50" onClick={() => setMobileOpen(false)} aria-label="Tutup menu"><X className="ml-3 mt-4 h-6 w-6 text-white" /></button>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 no-print">
          <button type="button" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Menu"><Menu className="h-5 w-5" /></button>
          <div className="flex-1" />
          <Bellmenu />
          <div className="relative">
            <button type="button" onClick={() => setUserMenu((o) => !o)} className="flex items-center gap-2 rounded-full py-1 pr-2 pl-1 hover:bg-slate-100">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-100 font-semibold text-navy-700">{user.full_name.slice(0, 1).toUpperCase()}</span>
              <span className="hidden text-left sm:block">
                <span className="block max-w-[180px] truncate text-sm font-medium text-slate-800">{user.full_name}</span>
                <span className="block text-xs text-slate-500">{ROLE_LABEL[user.role]}</span>
              </span>
              <ChevronDown className="h-4 w-4 text-slate-400" />
            </button>
            {userMenu && (
              <div className="absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
                <button type="button" onClick={() => nav('/profil')} className="flex w-full items-center gap-2 px-4 py-2.5 text-sm hover:bg-slate-50"><KeyRound className="h-4 w-4" /> Profil & Kata Laluan</button>
                <button type="button" onClick={logout} className="flex w-full items-center gap-2 px-4 py-2.5 text-sm text-red-600 hover:bg-red-50"><LogOut className="h-4 w-4" /> Log Keluar</button>
              </div>
            )}
          </div>
        </header>
        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl"><Outlet /></div>
        </main>
      </div>
    </div>
  );
}

export { Logo };

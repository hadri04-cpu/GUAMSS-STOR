import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  Package, Layers, Wallet, PackagePlus, PackageMinus, Hourglass, AlertTriangle, PackageX, LayoutDashboard, ClipboardList,
  ClipboardCheck, CheckCircle2, FilePlus2, Table2, BarChart3,
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid, LineChart, Line,
} from 'recharts';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDate, fmtMoney, fmtQty, fmtRM, MONTHS, REQUEST_STATUS, thisYear, TXN_TYPE } from '../lib/format';
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner, StatCard, StatusBadge, Table, useLoad } from '../components/ui';

// Palet kategori (disahkan untuk buta warna): slot 1 biru = Penerimaan, slot 2 oren = Pengeluaran
const C_IN = '#257de0';
const C_OUT = '#f47230';
const AXIS = { fontSize: 12, fill: '#64748b' };

function MoneyTooltip({ active, payload, label, labelFmt }) {
  if (!active || !payload || !payload.length) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-semibold text-slate-700">{labelFmt ? labelFmt(label) : label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-slate-700">
          <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
          {p.name}: <span className="font-semibold tabular-nums">RM {fmtMoney(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

function ChartCard({ title, table, children }) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card title={title} bodyClass="p-4" actions={
      <button type="button" onClick={() => setAsTable((v) => !v)} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100">
        {asTable ? <><BarChart3 className="h-3.5 w-3.5" /> Graf</> : <><Table2 className="h-3.5 w-3.5" /> Jadual</>}
      </button>}>
      {asTable ? <div className="max-h-72 overflow-auto">{table}</div> : <div className="h-72">{children}</div>}
    </Card>
  );
}

function MiniTable({ cols, rows }) {
  return (
    <table className="w-full text-sm">
      <thead><tr>{cols.map((c) => <th key={c.k} className={`th ${c.num ? 'text-right' : ''}`}>{c.l}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">
        {rows.map((r, i) => <tr key={i}>{cols.map((c) => <td key={c.k} className={`td ${c.num ? 'text-right tabular-nums' : ''}`}>{c.f ? c.f(r[c.k]) : r[c.k]}</td>)}</tr>)}
      </tbody>
    </table>
  );
}

function UserDashboard({ data }) {
  const nav = useNavigate();
  const { user } = useAuth();
  const s = data.stats;
  return (
    <>
      <PageHeader title={`Selamat datang, ${user.full_name}`} subtitle="Mohon stok sekolah dan pantau status permohonan anda" icon={LayoutDashboard}
        actions={<Button icon={FilePlus2} size="lg" onClick={() => nav('/katalog')}>Buat Permohonan Baharu</Button>} />
      <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard icon={ClipboardList} label="Permohonan aktif" value={s.active} tone="sky" onClick={() => nav('/permohonan-saya')} />
        <StatCard icon={ClipboardCheck} label="Perlu sahkan terima" value={s.to_confirm} tone={s.to_confirm ? 'amber' : 'slate'} onClick={() => nav('/permohonan-saya')} />
        <StatCard icon={CheckCircle2} label="Selesai" value={s.done} tone="green" />
        <StatCard icon={FilePlus2} label="Draf" value={s.drafts} tone="slate" />
      </div>
      <Card title="Permohonan Terkini" bodyClass="p-0">
        <Table rows={data.recent_requests} onRowClick={(r) => nav(`/permohonan/${r.id}`)} empty="Anda belum membuat sebarang permohonan"
          columns={[
            { key: 'request_no', label: 'No. Permohonan', render: (r) => r.request_no || <span className="text-slate-400">(Draf)</span> },
            { key: 'request_date', label: 'Tarikh', render: (r) => fmtDate(r.request_date) },
            { key: 'purpose', label: 'Tujuan', className: 'max-w-xs truncate' },
            { key: 'status', label: 'Status', render: (r) => <StatusBadge map={REQUEST_STATUS} value={r.status} /> },
          ]} />
      </Card>
    </>
  );
}

export default function Dashboard() {
  const nav = useNavigate();
  const [year, setYear] = useState(thisYear());
  const { data, loading, error, reload } = useLoad(() => api.get(`/dashboard?year=${year}`), [year]);
  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (data.role === 'PENGGUNA') return <UserDashboard data={data} />;
  const s = data.stats;
  const months = data.months.map((m) => ({ ...m, name: MONTHS[m.month - 1] }));
  const years = Array.from({ length: 5 }, (_, i) => thisYear() - i);

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Ringkasan kedudukan stor GUAMSS" icon={LayoutDashboard}
        actions={<select className="input w-auto" value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Tahun">{years.map((y) => <option key={y}>{y}</option>)}</select>} />

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard icon={Package} label="Jenis stok aktif" value={fmtQty(s.item_types)} tone="navy" onClick={() => nav('/stok')} />
        <StatCard icon={Layers} label="Jumlah kuantiti stok" value={fmtQty(s.total_qty)} sub="semua unit" tone="sky" />
        <StatCard icon={Wallet} label="Nilai stok semasa" value={fmtRM(s.total_value)} tone="indigo" onClick={() => nav('/laporan')} />
        <StatCard icon={Hourglass} label="Menunggu kelulusan" value={s.pending_requests} sub={`${s.awaiting_issue} menunggu pengeluaran`} tone={s.pending_requests ? 'amber' : 'slate'} onClick={() => nav('/permohonan')} />
        <StatCard icon={PackagePlus} label="Penerimaan bulan ini" value={fmtRM(s.receipts_value)} sub={`${s.receipts_count} transaksi`} tone="green" onClick={() => nav('/penerimaan')} />
        <StatCard icon={PackageMinus} label="Pengeluaran bulan ini" value={fmtRM(s.issues_value)} sub={`${s.issues_count} transaksi`} tone="sky" onClick={() => nav('/pengeluaran')} />
        <StatCard icon={AlertTriangle} label="Bawah paras minimum" value={s.below_min} tone={s.below_min ? 'amber' : 'slate'} onClick={() => nav('/stok?level=MINIMUM')} />
        <StatCard icon={PackageX} label="Stok habis" value={s.out_of_stock} tone={s.out_of_stock ? 'red' : 'slate'} onClick={() => nav('/stok?level=HABIS')} />
      </div>

      <div className="mb-6 grid gap-6 xl:grid-cols-2">
        <ChartCard title={`Penerimaan & Pengeluaran Bulanan ${year} (RM)`}
          table={<MiniTable rows={months} cols={[{ k: 'name', l: 'Bulan' }, { k: 'receipts', l: 'Penerimaan (RM)', num: true, f: fmtMoney }, { k: 'issues', l: 'Pengeluaran (RM)', num: true, f: fmtMoney }]} />}>
          <ResponsiveContainer>
            <BarChart data={months} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#eef2f7" />
              <XAxis dataKey="name" tick={AXIS} axisLine={false} tickLine={false} />
              <YAxis tick={AXIS} axisLine={false} tickLine={false} width={60} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v)} />
              <Tooltip content={<MoneyTooltip />} cursor={{ fill: '#f1f5f9' }} />
              <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="receipts" name="Penerimaan" fill={C_IN} radius={[4, 4, 0, 0]} maxBarSize={18} />
              <Bar dataKey="issues" name="Pengeluaran" fill={C_OUT} radius={[4, 4, 0, 0]} maxBarSize={18} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Nilai Stok Mengikut Kategori (RM)"
          table={<MiniTable rows={data.byCategory} cols={[{ k: 'category', l: 'Kategori' }, { k: 'items', l: 'Jenis', num: true }, { k: 'value', l: 'Nilai (RM)', num: true, f: fmtMoney }]} />}>
          {data.byCategory.length ? (
            <ResponsiveContainer>
              <BarChart data={data.byCategory} layout="vertical" margin={{ top: 4, right: 70, left: 8, bottom: 0 }}>
                <CartesianGrid horizontal={false} stroke="#eef2f7" />
                <XAxis type="number" tick={AXIS} axisLine={false} tickLine={false} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v)} />
                <YAxis type="category" dataKey="category" tick={AXIS} axisLine={false} tickLine={false} width={120} />
                <Tooltip content={<MoneyTooltip />} cursor={{ fill: '#f1f5f9' }} />
                <Bar dataKey="value" name="Nilai" fill={C_IN} radius={[0, 4, 4, 0]} maxBarSize={22}
                  label={{ position: 'right', fontSize: 11, fill: '#475569', formatter: (v) => fmtMoney(v) }} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty title="Tiada stok berdaftar" />}
        </ChartCard>

        <ChartCard title={`Kuantiti Diterima vs Dikeluarkan ${year}`}
          table={<MiniTable rows={months} cols={[{ k: 'name', l: 'Bulan' }, { k: 'receipts_qty', l: 'Diterima', num: true, f: fmtQty }, { k: 'issues_qty', l: 'Dikeluarkan', num: true, f: fmtQty }]} />}>
          <ResponsiveContainer>
            <LineChart data={months} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke="#eef2f7" />
              <XAxis dataKey="name" tick={AXIS} axisLine={false} tickLine={false} />
              <YAxis tick={AXIS} axisLine={false} tickLine={false} width={50} />
              <Tooltip formatter={(v) => fmtQty(v)} contentStyle={{ fontSize: 12, borderRadius: 8 }} />
              <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="receipts_qty" name="Diterima" stroke={C_IN} strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} />
              <Line type="monotone" dataKey="issues_qty" name="Dikeluarkan" stroke={C_OUT} strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Pergerakan Stok Tahunan (RM)"
          table={<MiniTable rows={data.yearly} cols={[{ k: 'year', l: 'Tahun' }, { k: 'receipts', l: 'Penerimaan (RM)', num: true, f: fmtMoney }, { k: 'issues', l: 'Pengeluaran (RM)', num: true, f: fmtMoney }, { k: 'transactions', l: 'Transaksi', num: true }]} />}>
          {data.yearly.length ? (
            <ResponsiveContainer>
              <BarChart data={data.yearly} barGap={2} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#eef2f7" />
                <XAxis dataKey="year" tick={AXIS} axisLine={false} tickLine={false} />
                <YAxis tick={AXIS} axisLine={false} tickLine={false} width={60} tickFormatter={(v) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v)} />
                <Tooltip content={<MoneyTooltip />} cursor={{ fill: '#f1f5f9' }} />
                <Legend iconType="square" wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="receipts" name="Penerimaan" fill={C_IN} radius={[4, 4, 0, 0]} maxBarSize={40} />
                <Bar dataKey="issues" name="Pengeluaran" fill={C_OUT} radius={[4, 4, 0, 0]} maxBarSize={40} />
              </BarChart>
            </ResponsiveContainer>
          ) : <Empty title="Tiada pergerakan" />}
        </ChartCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Aktiviti Transaksi Terkini" bodyClass="p-0" className="xl:col-span-2">
          <Table rows={data.recentTxns} empty="Tiada transaksi"
            onRowClick={(r) => r.ref_type === 'TERIMAAN' ? nav(`/penerimaan/${r.ref_id}`) : r.ref_type === 'KELUARAN' ? nav(`/pengeluaran/${r.ref_id}`) : null}
            columns={[
              { key: 'txn_date', label: 'Tarikh', render: (r) => fmtDate(r.txn_date) },
              { key: 'ref_no', label: 'Rujukan' },
              { key: 'txn_type', label: 'Jenis', render: (r) => <span className={r.direction > 0 ? 'text-emerald-700' : 'text-orange-700'}>{TXN_TYPE[r.txn_type]}</span> },
              { key: 'name', label: 'Stok' },
              { key: 'qty', label: 'Kuantiti', align: 'right', render: (r) => `${r.direction > 0 ? '+' : '−'}${fmtQty(r.qty)} ${r.unit}` },
              { key: 'total_value', label: 'Nilai (RM)', align: 'right', render: (r) => fmtMoney(r.total_value) },
            ]} />
        </Card>
        <Card title="Amaran Paras Stok" bodyClass="p-0" actions={<Link className="text-xs text-navy-600 hover:underline" to="/stok?level=MINIMUM">Lihat semua</Link>}>
          {data.alerts.length === 0 ? <Empty title="Semua stok mencukupi" /> : (
            <ul className="divide-y divide-slate-100">
              {data.alerts.map((a) => (
                <li key={a.id}><Link to={`/stok/${a.id}`} className="flex items-center justify-between gap-2 px-5 py-3 hover:bg-slate-50">
                  <span className="min-w-0"><span className="block truncate text-sm font-medium">{a.name}</span><span className="text-xs text-slate-500">{a.stock_code} · Min {fmtQty(a.min_level)}</span></span>
                  <span className={`flex items-center gap-1 whitespace-nowrap text-sm font-semibold ${a.current_qty <= 0 ? 'text-red-600' : 'text-amber-600'}`}>
                    {a.current_qty <= 0 ? <PackageX className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}{a.current_qty <= 0 ? 'Habis' : `${fmtQty(a.current_qty)} ${a.unit}`}
                  </span>
                </Link></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Permohonan Terkini" bodyClass="p-0" className="xl:col-span-3">
          <Table rows={data.recentRequests} onRowClick={(r) => nav(`/permohonan/${r.id}`)} empty="Tiada permohonan"
            columns={[
              { key: 'request_no', label: 'No. Permohonan' },
              { key: 'request_date', label: 'Tarikh', render: (r) => fmtDate(r.request_date) },
              { key: 'requester_name', label: 'Pemohon' },
              { key: 'department_name', label: 'Unit/Jabatan' },
              { key: 'status', label: 'Status', render: (r) => <StatusBadge map={REQUEST_STATUS} value={r.status} /> },
            ]} />
        </Card>
      </div>
    </>
  );
}

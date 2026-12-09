import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, FileText, Power, Package } from 'lucide-react';
import { api } from '../lib/api';
import { isCoord, useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime, fmtMoney, fmtQty, LEVEL_STATUS, thisYear, TXN_TYPE } from '../lib/format';
import ItemForm from '../components/ItemForm';
import DocLauncher from '../components/DocLauncher';
import { Badge, Button, Card, ConfirmModal, ErrorBox, PageHeader, Spinner, StatusBadge, Table, useLoad, useToast } from '../components/ui';

export default function ItemDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const [year, setYear] = useState(thisYear());
  const item = useLoad(() => api.get(`/items/${id}`), [id]);
  const txns = useLoad(() => api.get(`/items/${id}/transactions?year=${year}`), [id, year]);
  const [edit, setEdit] = useState(false);
  const [toggle, setToggle] = useState(false);
  const [doc, setDoc] = useState(false);
  if (item.loading) return <Spinner />;
  if (item.error) return <ErrorBox error={item.error} />;
  const it = item.data;
  const avg = it.current_qty > 0 ? it.current_value / it.current_qty : 0;
  const loc = [it.location_name, it.warehouse && `Gudang ${it.warehouse}`, it.row_no && `Baris ${it.row_no}`, it.rack_no && `Rak ${it.rack_no}`, it.level_no && `Tingkat ${it.level_no}`, it.bin_no && `Petak ${it.bin_no}`].filter(Boolean).join(', ');
  return (
    <>
      <Link to="/stok" className="mb-3 inline-flex items-center gap-1 text-sm text-navy-600 hover:underline no-print"><ArrowLeft className="h-4 w-4" /> Kembali ke senarai</Link>
      <PageHeader title={it.name} subtitle={`${it.reg_no} · Kod ${it.stock_code}`} icon={Package}
        actions={<>
          <Button variant="secondary" icon={FileText} onClick={() => setDoc(true)}>Kad Stok (KEW.PS-3)</Button>
          {isCoord(user) && <Button variant="secondary" icon={Power} onClick={() => setToggle(true)}>{it.status === 'AKTIF' ? 'Nyahaktifkan' : 'Aktifkan'}</Button>}
          {isCoord(user) && <Button icon={Pencil} onClick={() => setEdit(true)}>Kemaskini</Button>}
        </>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="card p-4"><p className="text-xs uppercase text-slate-500">Baki semasa</p><p className="text-2xl font-bold text-navy-800">{fmtQty(it.current_qty)} <span className="text-base font-medium">{it.unit}</span></p><StatusBadge map={LEVEL_STATUS} value={it.level_status} /></div>
        <div className="card p-4"><p className="text-xs uppercase text-slate-500">Nilai semasa</p><p className="text-2xl font-bold text-navy-800">RM {fmtMoney(it.current_value)}</p><p className="text-xs text-slate-500">Kos purata RM {fmtMoney(avg)} / {it.unit}</p></div>
        <div className="card p-4"><p className="text-xs uppercase text-slate-500">Paras (Min / Menokok / Maks)</p><p className="text-xl font-bold text-navy-800">{fmtQty(it.min_level)} / {fmtQty(it.reorder_level)} / {fmtQty(it.max_level)}</p></div>
        <div className="card p-4"><p className="text-xs uppercase text-slate-500">Status</p><p className="mt-1">{it.status === 'AKTIF' ? <Badge color="green">Aktif</Badge> : <Badge color="gray">Tidak Aktif</Badge>}</p><p className="mt-1 text-xs text-slate-500">Penilaian: {it.valuation_method || 'Ikut tetapan stor'}</p></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Maklumat Stok">
          <dl className="space-y-2.5 text-sm">
            {[['Perihal', it.description], ['No. Kad', it.card_no], ['Kategori', it.category_name], ['Kumpulan', it.stock_group], ['Unit', it.unit], ['Jenis pergerakan', it.movement_type], ['Lokasi', loc], ['Katalog permohonan', it.is_requestable ? 'Dipaparkan' : 'Tidak dipaparkan'], ['Baki awal', `${fmtQty(it.opening_qty)} (RM ${fmtMoney(it.opening_value)})`], ['Didaftar', fmtDateTime(it.created_at)]].map(([k, v]) => (
              <div key={k} className="grid grid-cols-5 gap-2"><dt className="col-span-2 text-slate-500">{k}</dt><dd className="col-span-3 font-medium">{v || '-'}</dd></div>
            ))}
          </dl>
        </Card>
        <Card title="Sejarah Pergerakan Stok" className="lg:col-span-2" bodyClass="p-0"
          actions={<select className="input w-auto py-1" value={year} onChange={(e) => setYear(Number(e.target.value))}>{Array.from({ length: 6 }, (_, i) => thisYear() - i).map((y) => <option key={y}>{y}</option>)}</select>}>
          {txns.loading ? <Spinner /> : (
            <Table rows={txns.data} empty="Tiada pergerakan bagi tahun ini" columns={[
              { key: 'txn_date', label: 'Tarikh', className: 'whitespace-nowrap', render: (r) => fmtDate(r.txn_date) },
              { key: 'ref_no', label: 'Rujukan', className: 'whitespace-nowrap', render: (r) => r.ref_type === 'TERIMAAN' ? <Link className="text-navy-600 hover:underline" to={`/penerimaan/${r.ref_id}`}>{r.ref_no}</Link> : r.ref_type === 'KELUARAN' ? <Link className="text-navy-600 hover:underline" to={`/pengeluaran/${r.ref_id}`}>{r.ref_no}</Link> : r.ref_no },
              { key: 'txn_type', label: 'Jenis', render: (r) => TXN_TYPE[r.txn_type] },
              { key: 'party', label: 'Pihak / Catatan', className: 'max-w-[200px] truncate', render: (r) => r.party || r.notes || '-' },
              { key: 'qty', label: 'Masuk/Keluar', align: 'right', render: (r) => <span className={r.direction > 0 ? 'text-emerald-700' : 'text-orange-700'}>{r.direction > 0 ? '+' : '−'}{fmtQty(r.qty)}</span> },
              { key: 'unit_cost', label: 'Kos/Unit', align: 'right', render: (r) => fmtMoney(r.unit_cost) },
              { key: 'balance_qty', label: 'Baki', align: 'right', render: (r) => <b>{fmtQty(r.balance_qty)}</b> },
              { key: 'balance_value', label: 'Nilai Baki', align: 'right', render: (r) => fmtMoney(r.balance_value) },
            ]} />
          )}
        </Card>
      </div>
      <ItemForm open={edit} onClose={() => setEdit(false)} item={it} onSaved={item.reload} />
      <DocLauncher open={doc} onClose={() => setDoc(false)} title="KEW.PS-3 Kad Daftar Stok" url={`/documents/kewps3/${id}?year=${year}`} />
      <ConfirmModal open={toggle} onClose={() => setToggle(false)} title={it.status === 'AKTIF' ? 'Nyahaktifkan stok' : 'Aktifkan stok'}
        message={it.status === 'AKTIF' ? 'Stok tidak aktif tidak boleh dipohon atau ditransaksikan. Rekod sejarah kekal tersimpan.' : 'Aktifkan semula stok ini?'}
        reasonLabel="Sebab" confirmText="Sahkan" variant={it.status === 'AKTIF' ? 'danger' : 'primary'}
        onConfirm={async ({ reason }) => {
          try {
            await api.post(`/items/${id}/status`, { status: it.status === 'AKTIF' ? 'TIDAK_AKTIF' : 'AKTIF', reason });
            toast.success('Status stok dikemas kini'); setToggle(false); item.reload();
          } catch (e) { toast.error(e.message); }
        }} />
    </>
  );
}

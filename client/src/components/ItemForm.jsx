import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { todayStr } from '../lib/format';
import { useMaster } from '../lib/master';
import { Alert, Button, Field, Modal, useToast } from './ui';

const EMPTY = {
  name: '', description: '', card_no: '', stock_code: '', stock_group: '', category_id: '', unit: '', movement_type: '', location_id: '',
  warehouse: '', row_no: '', rack_no: '', level_no: '', bin_no: '', max_level: '', reorder_level: '', min_level: '',
  opening_qty: '', opening_value: '', opening_date: todayStr(), valuation_method: '', is_requestable: true, status: 'AKTIF',
};

export default function ItemForm({ open, onClose, item, onSaved }) {
  const toast = useToast();
  const m = useMaster(['categories', 'locations', 'lookups']);
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErr('');
    setF(item ? Object.fromEntries(Object.keys(EMPTY).map((k) => [k, item[k] ?? ''])) : { ...EMPTY, opening_date: todayStr() });
  }, [open, item]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async () => {
    setErr(''); setBusy(true);
    try {
      const body = { ...f, version: item?.version };
      if (item) await api.put(`/items/${item.id}`, body);
      else await api.post('/items', body);
      toast.success(item ? 'Maklumat stok dikemas kini' : 'Stok baharu berjaya didaftarkan');
      onSaved?.();
      onClose();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const loc = m.locations.find((l) => String(l.id) === String(f.location_id));
  return (
    <Modal open={open} onClose={onClose} size="xl" title={item ? `Kemaskini Stok — ${item.reg_no}` : 'Daftar Stok Baharu'}
      footer={<><Button variant="secondary" onClick={onClose}>Batal</Button><Button loading={busy} onClick={save}>{item ? 'Simpan Perubahan' : 'Daftar Stok'}</Button></>}>
      <div className="space-y-5">
        {err && <Alert type="error">{err}</Alert>}
        <section>
          <h4 className="mb-3 text-sm font-semibold text-navy-700">Maklumat Stok</h4>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="Nama stok" required className="lg:col-span-2"><input className="input" value={f.name} onChange={set('name')} /></Field>
            <Field label="No. pendaftaran" hint="Dijana automatik"><input className="input" disabled value={item?.reg_no || 'Auto'} /></Field>
            <Field label="Perihal stok" className="sm:col-span-2 lg:col-span-3"><textarea className="input" rows={2} value={f.description} onChange={set('description')} /></Field>
            <Field label="No. kod stok" required><input className="input" value={f.stock_code} onChange={set('stock_code')} /></Field>
            <Field label="No. kad stok" hint="Kosongkan untuk guna no. pendaftaran"><input className="input" value={f.card_no} onChange={set('card_no')} /></Field>
            <Field label="Kategori stok" required>
              <select className="input" value={f.category_id} onChange={set('category_id')}><option value="">— Pilih —</option>{m.categories.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name}</option>)}</select>
            </Field>
            <Field label="Kumpulan stok">
              <select className="input" value={f.stock_group} onChange={set('stock_group')}><option value="">— Pilih —</option>{m.lookups.KUMPULAN_STOK.map((l) => <option key={l.id}>{l.label}</option>)}</select>
            </Field>
            <Field label="Unit pengukuran" required>
              <select className="input" value={f.unit} onChange={set('unit')}><option value="">— Pilih —</option>{m.lookups.UNIT.map((l) => <option key={l.id}>{l.label}</option>)}{f.unit && !m.lookups.UNIT.some((l) => l.label === f.unit) && <option>{f.unit}</option>}</select>
            </Field>
            <Field label="Jenis pergerakan stok">
              <select className="input" value={f.movement_type} onChange={set('movement_type')}><option value="">— Pilih —</option>{m.lookups.JENIS_PERGERAKAN.map((l) => <option key={l.id}>{l.label}</option>)}</select>
            </Field>
          </div>
        </section>
        <section>
          <h4 className="mb-3 text-sm font-semibold text-navy-700">Lokasi Penyimpanan</h4>
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Field label="Lokasi" className="sm:col-span-3 lg:col-span-2">
              <select className="input" value={f.location_id} onChange={(e) => {
                const l = m.locations.find((x) => String(x.id) === e.target.value);
                setF({ ...f, location_id: e.target.value, warehouse: f.warehouse || (l && l.warehouse) || '' });
              }}><option value="">— Pilih —</option>{m.locations.map((l) => <option key={l.id} value={l.id}>{l.name}{l.warehouse ? ` (${l.warehouse})` : ''}</option>)}</select>
            </Field>
            <Field label="Gudang/Seksyen"><input className="input" value={f.warehouse} onChange={set('warehouse')} placeholder={loc?.warehouse || ''} /></Field>
            <Field label="Baris"><input className="input" value={f.row_no} onChange={set('row_no')} /></Field>
            <Field label="Rak"><input className="input" value={f.rack_no} onChange={set('rack_no')} /></Field>
            <Field label="Tingkat"><input className="input" value={f.level_no} onChange={set('level_no')} /></Field>
            <Field label="Petak"><input className="input" value={f.bin_no} onChange={set('bin_no')} /></Field>
          </div>
        </section>
        <section>
          <h4 className="mb-3 text-sm font-semibold text-navy-700">Paras Stok & Penilaian</h4>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Paras maksimum"><input type="number" min="0" step="any" className="input" value={f.max_level} onChange={set('max_level')} /></Field>
            <Field label="Paras menokok"><input type="number" min="0" step="any" className="input" value={f.reorder_level} onChange={set('reorder_level')} /></Field>
            <Field label="Paras minimum"><input type="number" min="0" step="any" className="input" value={f.min_level} onChange={set('min_level')} /></Field>
            <Field label="Kaedah penilaian" hint="Kosong = ikut tetapan stor">
              <select className="input" value={f.valuation_method} onChange={set('valuation_method')}>
                <option value="">Ikut tetapan stor</option><option value="PURATA">Purata wajaran</option><option value="FIFO">FIFO (masuk dahulu keluar dahulu)</option>
              </select>
            </Field>
          </div>
        </section>
        {!item && (
          <section>
            <h4 className="mb-3 text-sm font-semibold text-navy-700">Baki Awal (jika ada)</h4>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Kuantiti baki awal"><input type="number" min="0" step="any" className="input" value={f.opening_qty} onChange={set('opening_qty')} /></Field>
              <Field label="Nilai baki awal (RM)" hint="Jumlah nilai bagi kuantiti baki awal"><input type="number" min="0" step="0.01" className="input" value={f.opening_value} onChange={set('opening_value')} /></Field>
              <Field label="Tarikh baki awal"><input type="date" className="input" value={f.opening_date} max={todayStr()} onChange={set('opening_date')} /></Field>
            </div>
          </section>
        )}
        <section className="flex flex-wrap gap-6">
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-navy-700" checked={!!f.is_requestable} onChange={set('is_requestable')} /> Papar dalam katalog permohonan Guru/AKP</label>
          <label className="flex items-center gap-2 text-sm">Status:
            <select className="input w-auto" value={f.status} onChange={set('status')}><option value="AKTIF">Aktif</option><option value="TIDAK_AKTIF">Tidak Aktif</option></select>
          </label>
        </section>
      </div>
    </Modal>
  );
}

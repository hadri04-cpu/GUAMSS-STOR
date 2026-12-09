import { useEffect, useRef, useState } from 'react';
import { Settings as SettingsIcon, Save, Plus, Pencil, Trash2, Upload } from 'lucide-react';
import { api } from '../lib/api';
import { isAdmin, useAuth } from '../lib/auth';
import { Alert, Badge, Button, Card, ConfirmModal, ErrorBox, Field, Modal, PageHeader, Spinner, Table, useLoad, useToast, cx } from '../components/ui';

function StoreInfo() {
  const { user } = useAuth();
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => api.get('/settings'), []);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const logoRef = useRef(null);
  const [logoV, setLogoV] = useState(Date.now());
  useEffect(() => { if (data) setF(data); }, [data]);
  if (loading || !f) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async () => {
    setBusy(true);
    try { await api.put('/settings', f); toast.success('Maklumat stor disimpan'); reload(); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const officers = [
    ['store_officer', 'Pegawai Stor'], ['technical_officer', 'Pegawai Teknikal'], ['approver', 'Pegawai Pelulus'], ['receiver', 'Pegawai Penerima'],
  ];
  return (
    <div className="space-y-6">
      <Alert type="info">Maklumat ini digunakan secara automatik dalam dokumen KEW.PS dan laporan. Isikan mengikut rekod rasmi sekolah.</Alert>
      <Card title="Maklumat Organisasi">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nama kementerian"><input className="input" value={f.ministry_name || ''} onChange={set('ministry_name')} /></Field>
          <Field label="Nama jabatan / sekolah"><input className="input" value={f.department_name || ''} onChange={set('department_name')} /></Field>
          <Field label="Alamat sekolah" className="sm:col-span-2"><input className="input" value={f.school_address || ''} onChange={set('school_address')} /></Field>
          <Field label="Kategori stor"><input className="input" value={f.store_category || ''} onChange={set('store_category')} placeholder="Cth: Stor Pejabat" /></Field>
          <Field label="Tahun penggunaan"><input type="number" className="input" value={f.usage_year || ''} onChange={set('usage_year')} /></Field>
          <Field label="Baki tahun sebelumnya (RM)" hint="Dikemas kini automatik semasa tutup tahun"><input type="number" step="0.01" className="input" value={f.previous_year_balance ?? ''} onChange={set('previous_year_balance')} /></Field>
        </div>
      </Card>
      <Card title="Pegawai Bertanggungjawab">
        <div className="grid gap-4 sm:grid-cols-2">
          {officers.map(([k, l]) => (
            <div key={k} className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 p-3">
              <Field label={`Nama ${l}`}><input className="input" value={f[`${k}_name`] || ''} onChange={set(`${k}_name`)} /></Field>
              <Field label={`Jawatan ${l}`}><input className="input" value={f[`${k}_position`] || ''} onChange={set(`${k}_position`)} /></Field>
            </div>
          ))}
        </div>
      </Card>
      <Card title="Konfigurasi Sistem">
        {!isAdmin(user) && <Alert type="info" className="mb-4">Hanya Admin boleh mengubah konfigurasi di bahagian ini.</Alert>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Kaedah penilaian stok (lalai)" hint="Boleh ditetapkan berbeza bagi setiap stok. Sahkan dengan tatacara kewangan berkuat kuasa.">
            <select className="input" disabled={!isAdmin(user)} value={f.valuation_method} onChange={set('valuation_method')}>
              <option value="PURATA">Purata wajaran (bergerak)</option><option value="FIFO">FIFO — masuk dahulu keluar dahulu</option>
            </select>
          </Field>
          <Field label="Tempoh sesi log masuk (jam)"><input type="number" min="1" max="24" className="input" disabled={!isAdmin(user)} value={f.session_hours} onChange={set('session_hours')} /></Field>
        </div>
      </Card>
      {isAdmin(user) && (
        <Card title="Logo Sekolah">
          <div className="flex flex-wrap items-center gap-4">
            {f.logo_path ? <img src={`/api/settings/logo?v=${logoV}`} alt="Logo" className="h-20 w-20 rounded-lg border object-contain p-1" /> : <div className="flex h-20 w-20 items-center justify-center rounded-lg border border-dashed text-xs text-slate-400">Tiada logo</div>}
            <input ref={logoRef} type="file" accept="image/png,image/jpeg" className="text-sm" />
            <Button variant="secondary" icon={Upload} onClick={async () => {
              const file = logoRef.current?.files?.[0];
              if (!file) return toast.error('Pilih fail logo (PNG/JPG)');
              const fd = new FormData(); fd.append('logo', file);
              try { await api.upload('/settings/logo', fd); toast.success('Logo dikemas kini'); setLogoV(Date.now()); reload(); } catch (e) { toast.error(e.message); }
            }}>Muat Naik Logo</Button>
          </div>
        </Card>
      )}
      <div className="flex justify-end"><Button size="lg" icon={Save} loading={busy} onClick={save}>Simpan Maklumat</Button></div>
    </div>
  );
}

const MASTER = {
  categories: { title: 'Kategori Stok', fields: [['code', 'Kod', true], ['name', 'Nama kategori', true], ['description', 'Keterangan']] },
  locations: { title: 'Lokasi Penyimpanan', fields: [['name', 'Nama lokasi', true], ['warehouse', 'Gudang/Seksyen']] },
  suppliers: { title: 'Pembekal', fields: [['name', 'Nama pembekal', true], ['reg_no', 'No. pendaftaran syarikat'], ['phone', 'Telefon'], ['email', 'E-mel'], ['address', 'Alamat']] },
  departments: { title: 'Jabatan / Unit', fields: [['name', 'Nama jabatan/unit', true]], adminOnly: true },
};

function MasterTab({ entity }) {
  const { user } = useAuth();
  const toast = useToast();
  const cfg = MASTER[entity];
  const canEdit = !cfg.adminOnly || isAdmin(user);
  const { data, loading, error, reload } = useLoad(() => api.get(`/master/${entity}?all=1`), [entity]);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      if (edit.id) await api.put(`/master/${entity}/${edit.id}`, edit); else await api.post(`/master/${entity}`, edit);
      toast.success('Disimpan'); setEdit(null); reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <Card title={cfg.title} bodyClass="p-0" actions={canEdit && <Button size="sm" icon={Plus} onClick={() => setEdit({ is_active: true })}>Tambah</Button>}>
      {error ? <ErrorBox error={error} /> : loading ? <Spinner /> : (
        <Table rows={data} empty="Tiada rekod" columns={[
          ...cfg.fields.slice(0, 3).map(([k, l]) => ({ key: k, label: l })),
          { key: 'is_active', label: 'Status', render: (r) => (r.is_active ? <Badge color="green">Aktif</Badge> : <Badge color="gray">Tidak aktif</Badge>) },
          ...(canEdit ? [{ key: 'act', label: '', align: 'right', render: (r) => (
            <div className="flex justify-end gap-1">
              <button type="button" aria-label="Edit" className="rounded p-1.5 text-slate-500 hover:bg-slate-100" onClick={() => setEdit(r)}><Pencil className="h-4 w-4" /></button>
              <button type="button" aria-label="Padam" className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600" onClick={() => setDel(r)}><Trash2 className="h-4 w-4" /></button>
            </div>) }] : []),
        ]} />
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Kemaskini ${cfg.title}` : `Tambah ${cfg.title}`}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Batal</Button><Button loading={busy} onClick={save}>Simpan</Button></>}>
        {edit && (
          <div className="space-y-4">
            {cfg.fields.map(([k, l, req]) => <Field key={k} label={l} required={req}><input className="input" value={edit[k] || ''} onChange={(e) => setEdit({ ...edit, [k]: e.target.value })} /></Field>)}
            {edit.id && <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-navy-700" checked={edit.is_active} onChange={(e) => setEdit({ ...edit, is_active: e.target.checked })} /> Aktif</label>}
          </div>
        )}
      </Modal>
      <ConfirmModal open={!!del} onClose={() => setDel(null)} title="Padam rekod?" variant="danger" confirmText="Padam"
        message="Rekod akan dipadam secara lembut (soft delete). Rekod yang masih digunakan tidak boleh dipadam — nyahaktifkan sahaja."
        onConfirm={async () => { try { await api.del(`/master/${entity}/${del.id}`); toast.success('Rekod dipadam'); setDel(null); reload(); } catch (e) { toast.error(e.message); setDel(null); } }} />
    </Card>
  );
}

const LOOKUP_LABEL = { UNIT: 'Unit Pengukuran', JENIS_TERIMAAN: 'Jenis Penerimaan', JENIS_PERGERAKAN: 'Jenis Pergerakan Stok', KUMPULAN_STOK: 'Kumpulan Stok' };

function LookupsTab() {
  const toast = useToast();
  const { data, loading, error, reload } = useLoad(() => api.get('/master/lookups?all=1'), []);
  const [newVal, setNewVal] = useState({});
  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  return (
    <div className="grid gap-6 md:grid-cols-2">
      {Object.entries(LOOKUP_LABEL).map(([type, label]) => (
        <Card key={type} title={label}>
          <ul className="mb-3 flex flex-wrap gap-2">
            {(data[type] || []).map((l) => (
              <li key={l.id}>
                <button type="button" title={l.is_active ? 'Klik untuk nyahaktif' : 'Klik untuk aktifkan'}
                  onClick={() => api.put(`/master/lookups/${l.id}`, { ...l, is_active: !l.is_active }).then(reload).catch((e) => toast.error(e.message))}
                  className={cx('rounded-full px-3 py-1 text-sm ring-1', l.is_active ? 'bg-sky-50 text-navy-700 ring-sky-200' : 'bg-slate-100 text-slate-400 line-through ring-slate-200')}>{l.label}</button>
              </li>
            ))}
          </ul>
          <form className="flex gap-2" onSubmit={(e) => {
            e.preventDefault();
            if (!newVal[type]) return;
            api.post('/master/lookups', { type, label: newVal[type] }).then(() => { setNewVal({ ...newVal, [type]: '' }); reload(); }).catch((er) => toast.error(er.message));
          }}>
            <input className="input" placeholder="Tambah nilai baharu" value={newVal[type] || ''} onChange={(e) => setNewVal({ ...newVal, [type]: e.target.value })} />
            <Button type="submit" variant="secondary" icon={Plus}>Tambah</Button>
          </form>
        </Card>
      ))}
    </div>
  );
}

const TABS = [['info', 'Maklumat Stor'], ['categories', 'Kategori'], ['locations', 'Lokasi'], ['suppliers', 'Pembekal'], ['departments', 'Jabatan/Unit'], ['lookups', 'Senarai Rujukan']];

export default function Settings() {
  const [tab, setTab] = useState('info');
  return (
    <>
      <PageHeader title="Tetapan Stor" subtitle="Maklumat utama stor, data induk dan senarai rujukan" icon={SettingsIcon} />
      <div className="mb-6 flex flex-wrap gap-1 rounded-xl bg-white p-1 shadow-sm ring-1 ring-slate-200">
        {TABS.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={cx('rounded-lg px-4 py-2 text-sm font-medium', tab === k ? 'bg-navy-700 text-white' : 'text-slate-600 hover:bg-slate-100')}>{l}</button>)}
      </div>
      {tab === 'info' ? <StoreInfo /> : tab === 'lookups' ? <LookupsTab /> : <MasterTab key={tab} entity={tab} />}
    </>
  );
}

import { useRef, useState } from 'react';
import { DatabaseBackup, Download, RotateCcw, Upload } from 'lucide-react';
import { api, download } from '../lib/api';
import { useAuth } from '../lib/auth';
import { fmtDateTime } from '../lib/format';
import { Alert, Button, Card, ConfirmModal, ErrorBox, Field, PageHeader, Spinner, Table, useLoad, useToast } from '../components/ui';

export default function BackupPage() {
  const toast = useToast();
  const { refresh } = useAuth();
  const { data, loading, error, reload } = useLoad(() => api.get('/backups'), []);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState(null);
  const fileRef = useRef(null);
  const doRestore = async ({ typed }) => {
    try {
      let r;
      if (restore.file) {
        const fd = new FormData(); fd.append('file', restore.file); fd.append('confirm', typed);
        r = await api.upload('/backups/restore', fd);
      } else r = await api.post('/backups/restore', { backup_id: restore.id, confirm: typed });
      toast.success(`Data dipulihkan. Sandaran keselamatan: ${r.safety_backup}. Sila log masuk semula.`);
      setRestore(null);
      refresh();
    } catch (e) { toast.error(e.message); setRestore(null); }
  };
  return (
    <>
      <PageHeader title="Sandaran & Pemulihan Data" subtitle="Simpan salinan pangkalan data dan pulihkan apabila perlu" icon={DatabaseBackup} />
      <div className="mb-6 grid gap-6 lg:grid-cols-2">
        <Card title="Buat Sandaran Baharu">
          <div className="space-y-3">
            <Field label="Catatan (pilihan)"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Cth: Sebelum tutup tahun 2026" /></Field>
            <Button icon={DatabaseBackup} loading={busy} onClick={async () => {
              setBusy(true);
              try { await api.post('/backups', { notes }); toast.success('Sandaran berjaya dibuat'); setNotes(''); reload(); } catch (e) { toast.error(e.message); } finally { setBusy(false); }
            }}>Sandarkan Sekarang</Button>
            <p className="text-xs text-slate-500">Muat turun dan simpan salinan sandaran di lokasi selamat yang berasingan (cth. storan awan rasmi sekolah).</p>
          </div>
        </Card>
        <Card title="Pulihkan daripada Fail">
          <div className="space-y-3">
            <Alert type="warn">Pemulihan akan <b>menggantikan semua data semasa</b>. Sandaran keselamatan dibuat secara automatik sebelum pemulihan.</Alert>
            <input ref={fileRef} type="file" accept=".gz,.json" className="block w-full text-sm" />
            <Button variant="danger" icon={Upload} onClick={() => { const f = fileRef.current?.files?.[0]; if (!f) toast.error('Pilih fail sandaran'); else setRestore({ file: f, file_name: f.name }); }}>Pulihkan Fail</Button>
          </div>
        </Card>
      </div>
      <Card title="Senarai Sandaran" bodyClass="p-0">
        {error ? <ErrorBox error={error} /> : loading ? <Spinner /> : (
          <Table rows={data} empty="Belum ada sandaran" columns={[
            { key: 'created_at', label: 'Tarikh', render: (r) => fmtDateTime(r.created_at) },
            { key: 'file_name', label: 'Fail', className: 'font-mono text-xs' },
            { key: 'size_bytes', label: 'Saiz', align: 'right', render: (r) => `${(r.size_bytes / 1024).toFixed(1)} KB` },
            { key: 'notes', label: 'Catatan' },
            { key: 'created_by_name', label: 'Oleh' },
            { key: 'a', label: '', align: 'right', render: (r) => r.exists && (
              <div className="flex justify-end gap-1">
                <Button size="sm" variant="secondary" icon={Download} onClick={() => download(`/backups/${r.id}/download`, r.file_name).catch((e) => toast.error(e.message))}>Muat turun</Button>
                <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => setRestore(r)}>Pulihkan</Button>
              </div>) },
          ]} />
        )}
      </Card>
      <ConfirmModal open={!!restore} onClose={() => setRestore(null)} title="Pulihkan data?" variant="danger" confirmText="Pulihkan" typeToConfirm="PULIHKAN"
        message={`Semua data semasa akan digantikan dengan kandungan ${restore?.file_name}. Semua pengguna akan dilog keluar.`} onConfirm={doRestore} />
    </>
  );
}

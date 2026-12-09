import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Check, CheckCircle2, ClipboardList, FileText, PackageCheck, PackageMinus, Search, Send, X, XCircle } from 'lucide-react';
import { api, newKey } from '../lib/api';
import { isCoord, isStaff, useAuth } from '../lib/auth';
import { fmtDate, fmtDateTime, fmtQty, REQUEST_STATUS, todayStr, TXN_STATUS } from '../lib/format';
import DocLauncher from '../components/DocLauncher';
import { Alert, Button, Card, ConfirmModal, ErrorBox, Field, PageHeader, Spinner, StatusBadge, useLoad, useToast, cx } from '../components/ui';

const STEPS = [
  { key: 'DIHANTAR', label: 'Dihantar' },
  { key: 'SEMAK', label: 'Semakan' },
  { key: 'KEPUTUSAN', label: 'Keputusan' },
  { key: 'KELUAR', label: 'Pengeluaran' },
  { key: 'SELESAI', label: 'Diterima' },
];
function stepIndex(status) {
  return { DRAF: -1, DIHANTAR: 0, DALAM_SEMAKAN: 1, DILULUSKAN: 2, DILULUSKAN_SEBAHAGIAN: 2, DITOLAK: 2, MENUNGGU_PENGELUARAN: 2, DIKELUARKAN: 3, SELESAI: 4, DIBATALKAN: -1 }[status];
}
const ACTION_LABEL = { SEMAK: 'Mula disemak', LULUS: 'Diluluskan', LULUS_SEBAHAGIAN: 'Diluluskan sebahagian', TOLAK: 'Ditolak', BATAL: 'Dibatalkan', TUTUP_BAKI: 'Baki kelulusan ditutup' };

export default function RequestDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const { data: r, loading, error, reload } = useLoad(() => api.get(`/requests/${id}`), [id]);
  const [approve, setApprove] = useState({});
  const [decisionNotes, setDecisionNotes] = useState('');
  const [issueQty, setIssueQty] = useState({});
  const [issueInfo, setIssueInfo] = useState({ issue_date: todayStr(), recipient_name: '', notes: '' });
  const [recvQty, setRecvQty] = useState({});
  const [modal, setModal] = useState(null);
  const [doc, setDoc] = useState(false);
  const issueKey = useRef(newKey());

  useEffect(() => {
    if (!r) return;
    setApprove(Object.fromEntries(r.items.map((i) => [i.id, i.qty_approved ?? Math.min(i.qty_requested, i.current_qty ?? i.qty_requested)])));
    setIssueQty(Object.fromEntries(r.items.map((i) => [i.id, Math.max(0, (i.qty_approved || 0) - i.qty_issued)])));
    setRecvQty(Object.fromEntries(r.items.map((i) => [i.id, i.qty_issued]))); // kumulatif semua pengeluaran
    setIssueInfo((x) => ({ ...x, recipient_name: r.requester_name }));
  }, [r]);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox error={error} />;
  const owner = r.requester_id === user.id;
  const coord = isCoord(user);
  const canDecide = coord && ['DIHANTAR', 'DALAM_SEMAKAN'].includes(r.status);
  const canIssue = coord && ['DILULUSKAN', 'DILULUSKAN_SEBAHAGIAN'].includes(r.status);
  const canConfirm = owner && r.status === 'DIKELUARKAN';
  // Sebahagian stok telah dikeluarkan: "batal" menutup baki kelulusan (permohonan diselesaikan).
  const delivered = r.issues.some((s) => s.status === 'DISAHKAN');
  const draftIssue = r.issues.find((i) => i.status === 'DRAF');
  const act = async (fn, msg) => { try { await fn(); toast.success(msg); setModal(null); reload(); } catch (e) { toast.error(e.message); setModal(null); } };
  const si = stepIndex(r.status);

  return (
    <>
      <button type="button" onClick={() => nav(-1)} className="mb-3 inline-flex items-center gap-1 text-sm text-navy-600 hover:underline"><ArrowLeft className="h-4 w-4" /> Kembali</button>
      <PageHeader title={r.request_no ? `Permohonan ${r.request_no}` : 'Draf Permohonan'} subtitle={`${r.requester_name} · ${r.department_name || '-'}`} icon={ClipboardList}
        actions={<>
          {r.status !== 'DRAF' && <Button variant="secondary" icon={FileText} onClick={() => setDoc(true)}>KEW.PS-8</Button>}
          {owner && r.status === 'DRAF' && <Button icon={Send} onClick={() => setModal('submit')}>Hantar Permohonan</Button>}
          {coord && r.status === 'DIHANTAR' && <Button variant="secondary" icon={Search} onClick={() => act(() => api.post(`/requests/${r.id}/review`), 'Permohonan dalam semakan')}>Mula Semakan</Button>}
          {((owner && ['DRAF', 'DIHANTAR'].includes(r.status)) || (coord && ['DIHANTAR', 'DALAM_SEMAKAN', 'DILULUSKAN', 'DILULUSKAN_SEBAHAGIAN'].includes(r.status))) &&
            <Button variant="secondary" icon={XCircle} onClick={() => setModal('cancel')}>{delivered ? 'Tutup Baki' : 'Batalkan'}</Button>}
        </>} />

      {/* Garis masa status */}
      <Card className="mb-6" bodyClass="px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusBadge map={REQUEST_STATUS} value={r.status} />
          {['DITOLAK', 'DIBATALKAN', 'DRAF'].includes(r.status) ? null : (
            <ol className="flex flex-1 items-center justify-end gap-1 overflow-x-auto sm:gap-2">
              {STEPS.map((s, i) => (
                <li key={s.key} className="flex items-center gap-1 sm:gap-2">
                  <span className={cx('flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold', i <= si ? 'bg-navy-700 text-white' : 'bg-slate-200 text-slate-500')}>{i < si || r.status === 'SELESAI' ? <Check className="h-4 w-4" /> : i + 1}</span>
                  <span className={cx('hidden text-xs sm:inline', i <= si ? 'font-semibold text-navy-800' : 'text-slate-500')}>{s.label}</span>
                  {i < STEPS.length - 1 && <span className={cx('h-0.5 w-4 sm:w-8', i < si ? 'bg-navy-700' : 'bg-slate-200')} />}
                </li>
              ))}
            </ol>
          )}
        </div>
      </Card>

      {canConfirm && <Alert type="warn" className="mb-4">Stok telah dikeluarkan. Sila semak kuantiti yang diterima dan klik <b>Sahkan Penerimaan</b>.</Alert>}
      {r.status === 'DITOLAK' && <Alert type="error" className="mb-4">Permohonan ditolak. Catatan: {r.decision_notes || '-'}</Alert>}
      {draftIssue && coord && <Alert type="warn" className="mb-4">Pengeluaran draf <Link className="font-semibold underline" to={`/pengeluaran/${draftIssue.id}`}>{draftIssue.issue_no}</Link> menunggu pengesahan.</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Maklumat Pemohon">
          <dl className="space-y-2.5 text-sm">
            {[['Nama', r.requester_name], ['Jawatan', r.requester_position], ['Unit/Jabatan', r.department_name], ['Tarikh permohonan', fmtDate(r.request_date)], ['Dihantar', fmtDateTime(r.submitted_at)], ['Tujuan', r.purpose], ['Catatan', r.notes], ['Disemak oleh', r.reviewed_by_name], ['Catatan keputusan', r.decision_notes]].map(([k, v]) => (
              <div key={k} className="grid grid-cols-5 gap-2"><dt className="col-span-2 text-slate-500">{k}</dt><dd className="col-span-3 font-medium">{v || '-'}</dd></div>
            ))}
          </dl>
        </Card>

        <Card title="Senarai Stok Dipohon" className="lg:col-span-2" bodyClass="p-0">
          <div className="overflow-x-auto">
            <table className="min-w-full">
              <thead><tr>
                <th className="th">Stok</th><th className="th text-right">Dipohon</th>
                {isStaff(user) && <th className="th text-right">Baki Stor</th>}
                <th className="th text-right">Diluluskan</th><th className="th text-right">Dikeluarkan</th><th className="th text-right">Diterima</th>
              </tr></thead>
              <tbody className="divide-y">
                {r.items.map((i) => (
                  <tr key={i.id}>
                    <td className="td"><p className="font-medium">{i.name}</p><p className="text-xs text-slate-500">{i.stock_code}</p></td>
                    <td className="td text-right tabular-nums">{fmtQty(i.qty_requested)} {i.unit}</td>
                    {isStaff(user) && <td className={cx('td text-right tabular-nums', i.current_qty < i.qty_requested && 'font-semibold text-red-600')}>{fmtQty(i.current_qty)}</td>}
                    <td className="td text-right">
                      {canDecide ? (
                        <input type="number" min="0" max={Math.min(i.qty_requested, i.current_qty)} step="any" className="input w-24 text-right" value={approve[i.id] ?? ''} onChange={(e) => setApprove({ ...approve, [i.id]: e.target.value })} aria-label={`Kuantiti diluluskan ${i.name}`} />
                      ) : fmtQty(i.qty_approved)}
                    </td>
                    <td className="td text-right tabular-nums">{fmtQty(i.qty_issued)}</td>
                    <td className="td text-right">
                      {canConfirm ? <input type="number" min="0" max={i.qty_issued} step="any" className="input w-24 text-right" value={recvQty[i.id] ?? ''} onChange={(e) => setRecvQty({ ...recvQty, [i.id]: e.target.value })} aria-label={`Kuantiti diterima ${i.name}`} /> : fmtQty(i.qty_received)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canDecide && (
            <div className="space-y-3 border-t bg-sky-50/50 p-4">
              <p className="text-sm font-semibold text-navy-800">Keputusan Penyelaras Stor</p>
              <p className="text-xs text-slate-600">Kuantiti diluluskan boleh kurang daripada dipohon (kelulusan sebahagian), tetapi tidak melebihi baki stor semasa. Baki stok hanya berkurang apabila pengeluaran disahkan.</p>
              <Field label="Catatan keputusan (wajib jika ditolak)"><textarea className="input" rows={2} value={decisionNotes} onChange={(e) => setDecisionNotes(e.target.value)} /></Field>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="danger" icon={X} onClick={() => setModal('reject')}>Tolak</Button>
                <Button variant="success" icon={CheckCircle2} onClick={() => setModal('approve')}>Luluskan</Button>
              </div>
            </div>
          )}
          {canIssue && (
            <div className="space-y-3 border-t bg-emerald-50/40 p-4">
              <p className="text-sm font-semibold text-navy-800">Proses Pengeluaran Stok</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Tarikh pengeluaran"><input type="date" className="input" max={todayStr()} value={issueInfo.issue_date} onChange={(e) => setIssueInfo({ ...issueInfo, issue_date: e.target.value })} /></Field>
                <Field label="Nama penerima"><input className="input" value={issueInfo.recipient_name} onChange={(e) => setIssueInfo({ ...issueInfo, recipient_name: e.target.value })} /></Field>
                <Field label="Catatan"><input className="input" value={issueInfo.notes} onChange={(e) => setIssueInfo({ ...issueInfo, notes: e.target.value })} /></Field>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                {r.items.filter((i) => (i.qty_approved || 0) - i.qty_issued > 0).map((i) => (
                  <label key={i.id} className="flex items-center justify-between gap-2 rounded-lg border bg-white px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{i.name} <span className="text-xs text-slate-500">(lulus {fmtQty(i.qty_approved)}, baki {fmtQty(i.current_qty)})</span></span>
                    <input type="number" min="0" step="any" className="input w-24 text-right" value={issueQty[i.id] ?? ''} onChange={(e) => setIssueQty({ ...issueQty, [i.id]: e.target.value })} />
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" onClick={() => setModal('issueDraft')}>Simpan sebagai Draf</Button>
                <Button variant="success" icon={PackageMinus} onClick={() => setModal('issue')}>Sahkan Pengeluaran</Button>
              </div>
            </div>
          )}
          {canConfirm && (
            <div className="flex justify-end border-t bg-amber-50/50 p-4">
              <Button variant="success" icon={PackageCheck} onClick={() => setModal('receive')}>Sahkan Penerimaan</Button>
            </div>
          )}
        </Card>

        {(r.approvals.length > 0 || r.issues.length > 0) && (
          <Card title="Sejarah Tindakan" className="lg:col-span-3">
            <ul className="space-y-3 text-sm">
              {r.approvals.map((a) => (
                <li key={`a${a.id}`} className="flex gap-3"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-navy-500" />
                  <div><p><b>{ACTION_LABEL[a.action] || a.action}</b> oleh {a.approver_name} <span className="text-slate-500">· {fmtDateTime(a.created_at)}</span></p>{a.notes && <p className="text-slate-600">“{a.notes}”</p>}</div>
                </li>
              ))}
              {r.issues.map((s) => (
                <li key={`i${s.id}`} className="flex gap-3"><span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
                  <p>Pengeluaran <Link className="font-semibold text-navy-600 hover:underline" to={`/pengeluaran/${s.id}`}>{s.issue_no}</Link> ({fmtDate(s.issue_date)}) <StatusBadge map={TXN_STATUS} value={s.status} />{s.received_confirmed_at && <span className="text-slate-500"> · diterima {fmtDateTime(s.received_confirmed_at)}</span>}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <DocLauncher open={doc} onClose={() => setDoc(false)} title={`KEW.PS-8 ${r.request_no || ''}`} url={`/documents/kewps8/${r.id}`} />
      <ConfirmModal open={modal === 'submit'} onClose={() => setModal(null)} title="Hantar permohonan?" confirmText="Hantar"
        message="Permohonan akan dihantar kepada Penyelaras Stor untuk semakan."
        onConfirm={() => act(() => api.post(`/requests/${r.id}/submit`), 'Permohonan dihantar')} />
      <ConfirmModal open={modal === 'cancel'} onClose={() => setModal(null)} title={delivered ? 'Tutup baki permohonan?' : 'Batalkan permohonan?'} variant="danger" confirmText={delivered ? 'Tutup Baki' : 'Batalkan'} reasonLabel="Sebab (pilihan)"
        message={delivered ? 'Baki kuantiti diluluskan yang belum dikeluarkan tidak akan dikeluarkan. Permohonan akan ditandakan Selesai.' : 'Permohonan yang dibatalkan tidak boleh diaktifkan semula.'}
        onConfirm={({ reason }) => act(() => api.post(`/requests/${r.id}/cancel`, { reason }), delivered ? 'Baki permohonan ditutup' : 'Permohonan dibatalkan')} />
      <ConfirmModal open={modal === 'approve'} onClose={() => setModal(null)} title="Luluskan permohonan?" variant="success" confirmText="Luluskan"
        message={<ul className="list-disc pl-5">{r.items.map((i) => <li key={i.id}>{i.name}: {fmtQty(approve[i.id])} / {fmtQty(i.qty_requested)} {i.unit}</li>)}</ul>}
        onConfirm={() => act(() => api.post(`/requests/${r.id}/decide`, { decision: 'LULUS', notes: decisionNotes, version: r.version, items: r.items.map((i) => ({ id: i.id, qty_approved: approve[i.id] })) }), 'Keputusan direkodkan & pemohon dimaklumkan')} />
      <ConfirmModal open={modal === 'reject'} onClose={() => setModal(null)} title="Tolak permohonan?" variant="danger" confirmText="Tolak"
        message={decisionNotes.trim() ? `Catatan: ${decisionNotes}` : <Alert type="warn">Sila isi catatan keputusan (sebab penolakan) terlebih dahulu.</Alert>}
        onConfirm={() => (decisionNotes.trim() ? act(() => api.post(`/requests/${r.id}/decide`, { decision: 'TOLAK', notes: decisionNotes, version: r.version }), 'Permohonan ditolak & pemohon dimaklumkan') : setModal(null))} />
      {['issue', 'issueDraft'].map((k) => (
        <ConfirmModal key={k} open={modal === k} onClose={() => setModal(null)} title={k === 'issue' ? 'Sahkan pengeluaran stok?' : 'Simpan pengeluaran sebagai draf?'} variant={k === 'issue' ? 'success' : 'primary'} confirmText={k === 'issue' ? 'Sahkan & Tolak Baki' : 'Simpan Draf'}
          message={k === 'issue' ? 'Baki stok akan ditolak dan pemohon dimaklumkan untuk mengambil stok serta mengesahkan penerimaan.' : 'Status permohonan menjadi "Menunggu Pengeluaran". Baki belum ditolak sehingga draf disahkan.'}
          onConfirm={() => act(() => api.post(`/requests/${r.id}/issue`, { ...issueInfo, draft: k === 'issueDraft', idempotency_key: issueKey.current, items: Object.entries(issueQty).map(([rid, qty]) => ({ request_item_id: Number(rid), qty })) }).then((x) => { issueKey.current = newKey(); return x; }), k === 'issue' ? 'Pengeluaran disahkan' : 'Draf pengeluaran disimpan')} />
      ))}
      <ConfirmModal open={modal === 'receive'} onClose={() => setModal(null)} title="Sahkan penerimaan stok?" variant="success" confirmText="Sahkan" reasonLabel="Catatan (pilihan)"
        message="Dengan mengesahkan, anda mengaku telah menerima stok seperti kuantiti yang dinyatakan."
        onConfirm={({ reason }) => act(() => api.post(`/requests/${r.id}/confirm-receipt`, { notes: reason || undefined, items: Object.entries(recvQty).map(([rid, q]) => ({ request_item_id: Number(rid), qty_received: q })) }), 'Penerimaan disahkan. Terima kasih!')} />
    </>
  );
}

import { useEffect, useState } from 'react';
import { FileDown, FileSpreadsheet, Printer } from 'lucide-react';
import { api, download } from '../lib/api';
import DocView from './DocView';
import { Button, ErrorBox, Modal, Spinner, useToast } from './ui';

export async function openPdf(url) {
  const res = await fetch(`/api${url}${url.includes('?') ? '&' : '?'}format=pdf`, { credentials: 'same-origin', headers: { 'X-Requested-With': 'estor' } });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Gagal menjana PDF');
  const blob = await res.blob();
  const u = URL.createObjectURL(blob);
  window.open(u, '_blank');
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}

export function DocActions({ url, name }) {
  const toast = useToast();
  const sep = url.includes('?') ? '&' : '?';
  return (
    <>
      <Button variant="secondary" icon={Printer} onClick={() => openPdf(url).catch((e) => toast.error(e.message))}>Cetak</Button>
      <Button variant="secondary" icon={FileDown} onClick={() => download(`${url}${sep}format=pdf`, `${name}.pdf`).catch((e) => toast.error(e.message))}>PDF</Button>
      <Button variant="secondary" icon={FileSpreadsheet} onClick={() => download(`${url}${sep}format=xlsx`, `${name}.xlsx`).catch((e) => toast.error(e.message))}>Excel</Button>
    </>
  );
}

/** Modal pratonton dokumen dengan pilihan cetak / PDF / Excel */
export default function DocLauncher({ open, onClose, url, title }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    if (!open) return;
    setState({ loading: true });
    api.get(url).then((m) => setState({ model: m })).catch((e) => setState({ error: e }));
  }, [open, url]);
  return (
    <Modal open={open} onClose={onClose} title={title} size="xl" footer={<><DocActions url={url} name={title.replace(/\s+/g, '_')} /><Button onClick={onClose}>Tutup</Button></>}>
      <div className="bg-slate-100 p-2">
        {state.loading ? <Spinner /> : state.error ? <ErrorBox error={state.error} /> : <DocView model={state.model} />}
      </div>
    </Modal>
  );
}

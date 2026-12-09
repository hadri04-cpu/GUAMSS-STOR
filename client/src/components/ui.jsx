import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, X, XCircle, Inbox } from 'lucide-react';

const cx = (...c) => c.filter(Boolean).join(' ');
export { cx };

// ---------------- Butang
const VARIANTS = {
  primary: 'bg-navy-700 text-white hover:bg-navy-800 focus-visible:ring-navy-300',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 focus-visible:ring-slate-200',
  success: 'bg-emerald-600 text-white hover:bg-emerald-700 focus-visible:ring-emerald-200',
  danger: 'bg-red-600 text-white hover:bg-red-700 focus-visible:ring-red-200',
  ghost: 'text-slate-600 hover:bg-slate-100',
  light: 'bg-sky-50 text-navy-700 hover:bg-sky-100 border border-sky-200',
};
export function Button({ variant = 'primary', size = 'md', loading, icon: Icon, children, className, ...props }) {
  const sizes = { sm: 'px-2.5 py-1.5 text-xs', md: 'px-4 py-2 text-sm', lg: 'px-5 py-2.5 text-base' };
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || loading}
      className={cx('inline-flex items-center justify-center gap-2 rounded-lg font-medium transition focus-visible:outline-none focus-visible:ring-2 disabled:cursor-not-allowed disabled:opacity-60',
        VARIANTS[variant], sizes[size], className)}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : Icon ? <Icon className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}

// ---------------- Lencana status
const BADGE = {
  slate: 'bg-slate-100 text-slate-700 ring-slate-200', gray: 'bg-gray-100 text-gray-600 ring-gray-200',
  blue: 'bg-blue-50 text-blue-700 ring-blue-200', indigo: 'bg-indigo-50 text-indigo-700 ring-indigo-200',
  green: 'bg-green-50 text-green-700 ring-green-200', teal: 'bg-teal-50 text-teal-700 ring-teal-200',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200', red: 'bg-red-50 text-red-700 ring-red-200',
  amber: 'bg-amber-50 text-amber-700 ring-amber-200', orange: 'bg-orange-50 text-orange-700 ring-orange-200',
  sky: 'bg-sky-50 text-sky-700 ring-sky-200',
};
export function Badge({ color = 'slate', children }) {
  return <span className={cx('inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset', BADGE[color])}>{children}</span>;
}
export function StatusBadge({ map, value }) {
  const s = map[value] || { label: value, color: 'slate' };
  return <Badge color={s.color}>{s.label}</Badge>;
}

// ---------------- Kepala halaman & kad
export function PageHeader({ title, subtitle, actions, icon: Icon }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between no-print">
      <div className="flex items-center gap-3">
        {Icon && <div className="hidden h-11 w-11 items-center justify-center rounded-xl bg-navy-700 text-white sm:flex"><Icon className="h-5 w-5" /></div>}
        <div>
          <h1 className="text-xl font-bold text-navy-800 sm:text-2xl">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, bodyClass = 'p-5' }) {
  return (
    <div className={cx('card', className)}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h2 className="font-semibold text-navy-800">{title}</h2>
          {actions}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
    </div>
  );
}

export function Field({ label, required, hint, error, children, className }) {
  return (
    <label className={cx('block', className)}>
      {label && <span className="label">{label}{required && <span className="text-red-500"> *</span>}</span>}
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
      {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
    </label>
  );
}

export function Spinner({ label = 'Memuatkan...' }) {
  return <div className="flex items-center justify-center gap-2 py-12 text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />{label}</div>;
}

export function Empty({ title = 'Tiada rekod', text, action }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-12 text-center text-slate-500">
      <Inbox className="h-10 w-10 text-slate-300" />
      <p className="font-medium text-slate-600">{title}</p>
      {text && <p className="text-sm">{text}</p>}
      {action}
    </div>
  );
}

export function Alert({ type = 'info', children, className }) {
  const s = {
    info: ['bg-sky-50 text-sky-800 border-sky-200', Info], warn: ['bg-amber-50 text-amber-800 border-amber-200', AlertTriangle],
    error: ['bg-red-50 text-red-800 border-red-200', XCircle], success: ['bg-emerald-50 text-emerald-800 border-emerald-200', CheckCircle2],
  }[type];
  const Icon = s[1];
  return <div className={cx('flex gap-2.5 rounded-lg border px-4 py-3 text-sm', s[0], className)}><Icon className="mt-0.5 h-4 w-4 shrink-0" /><div>{children}</div></div>;
}

// ---------------- Modal
export function Modal({ open, onClose, title, children, footer, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4 no-print" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className={cx('flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', w)} role="dialog" aria-modal="true">
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h3 className="text-lg font-semibold text-navy-800">{title}</h3>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" aria-label="Tutup"><X className="h-5 w-5" /></button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t bg-slate-50 px-5 py-3 rounded-b-2xl">{footer}</div>}
      </div>
    </div>
  );
}

/** Modal pengesahan dengan pilihan input sebab */
export function ConfirmModal({ open, onClose, onConfirm, title, message, confirmText = 'Sahkan', variant = 'primary', reasonLabel, reasonRequired, typeToConfirm }) {
  const [reason, setReason] = useState('');
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setReason(''); setTyped(''); } }, [open]);
  const disabled = (reasonRequired && !reason.trim()) || (typeToConfirm && typed !== typeToConfirm);
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm"
      footer={<>
        <Button variant="secondary" onClick={onClose}>Batal</Button>
        <Button variant={variant} loading={busy} disabled={disabled} onClick={async () => {
          setBusy(true);
          try { await onConfirm({ reason, typed }); } finally { setBusy(false); }
        }}>{confirmText}</Button>
      </>}>
      <div className="space-y-3 text-sm text-slate-600">
        {typeof message === 'string' ? <p>{message}</p> : message}
        {reasonLabel && <Field label={reasonLabel} required={reasonRequired}><textarea className="input" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
        {typeToConfirm && <Field label={`Taip "${typeToConfirm}" untuk mengesahkan`}><input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} /></Field>}
      </div>
    </Modal>
  );
}

// ---------------- Toast
const ToastCtx = createContext(null);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((type, text) => {
    const id = Math.random();
    setItems((x) => [...x, { id, type, text }]);
    setTimeout(() => setItems((x) => x.filter((t) => t.id !== id)), type === 'error' ? 7000 : 4000);
  }, []);
  const api = { success: (t) => push('success', t), error: (t) => push('error', t), info: (t) => push('info', t) };
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="fixed right-4 bottom-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2 no-print">
        {items.map((t) => (
          <div key={t.id} className={cx('flex items-start gap-2 rounded-xl px-4 py-3 text-sm text-white shadow-lg',
            t.type === 'success' ? 'bg-emerald-600' : t.type === 'error' ? 'bg-red-600' : 'bg-navy-700')}>
            {t.type === 'success' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : t.type === 'error' ? <XCircle className="mt-0.5 h-4 w-4 shrink-0" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------------- Jadual ringkas
export function Table({ columns, rows, onRowClick, empty, rowKey = 'id' }) {
  if (!rows || !rows.length) return <Empty title={empty || 'Tiada rekod'} />;
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200">
        <thead><tr>{columns.map((c) => <th key={c.key} className={cx('th', c.align === 'right' && 'text-right', c.className)}>{c.label}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100 bg-white">
          {rows.map((r, i) => (
            <tr key={r[rowKey] ?? i} onClick={onRowClick ? () => onRowClick(r) : undefined} className={cx(onRowClick && 'cursor-pointer hover:bg-sky-50/60')}>
              {columns.map((c) => <td key={c.key} className={cx('td', c.align === 'right' && 'text-right tabular-nums', c.className)}>{c.render ? c.render(r) : r[c.key] ?? '-'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Hook ringkas untuk memuatkan data */
export function useLoad(fn, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try { setState({ data: await fn(), loading: false, error: null }); } catch (e) { setState({ data: null, loading: false, error: e }); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (d) => setState((s) => ({ ...s, data: typeof d === 'function' ? d(s.data) : d })) };
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null;
  return <Alert type="error">{error.message || String(error)} {onRetry && <button className="ml-2 underline" onClick={onRetry}>Cuba lagi</button>}</Alert>;
}

export function StatCard({ icon: Icon, label, value, sub, tone = 'navy', onClick }) {
  const tones = {
    navy: 'bg-navy-700 text-white', sky: 'bg-sky-100 text-sky-700', green: 'bg-emerald-100 text-emerald-700',
    amber: 'bg-amber-100 text-amber-700', red: 'bg-red-100 text-red-700', indigo: 'bg-indigo-100 text-indigo-700', slate: 'bg-slate-100 text-slate-700',
  };
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className={cx('card flex items-center gap-4 p-4 text-left transition', onClick && 'hover:-translate-y-0.5 hover:shadow-md')}>
      <div className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-xl', tones[tone])}><Icon className="h-6 w-6" /></div>
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
        <p className="truncate text-xl font-bold text-navy-800">{value}</p>
        {sub && <p className="truncate text-xs text-slate-500">{sub}</p>}
      </div>
    </button>
  );
}

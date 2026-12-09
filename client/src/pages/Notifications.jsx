import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck } from 'lucide-react';
import { api } from '../lib/api';
import { fmtDateTime } from '../lib/format';
import { Button, Card, Empty, ErrorBox, PageHeader, Spinner, useLoad, cx } from '../components/ui';

export default function Notifications() {
  const nav = useNavigate();
  const { data, loading, error, reload } = useLoad(() => api.get('/notifications?limit=all'), []);
  return (
    <>
      <PageHeader title="Notifikasi" icon={Bell} actions={<Button variant="secondary" icon={CheckCheck} onClick={() => api.post('/notifications/read-all').then(reload)}>Tandakan semua dibaca</Button>} />
      <Card bodyClass="p-0">
        {error ? <ErrorBox error={error} /> : loading ? <Spinner /> : data.items.length === 0 ? <Empty title="Tiada notifikasi" /> : (
          <ul className="divide-y">
            {data.items.map((n) => (
              <li key={n.id}>
                <button type="button" className={cx('w-full px-5 py-4 text-left hover:bg-slate-50', !n.is_read && 'bg-sky-50/60')}
                  onClick={async () => { if (!n.is_read) await api.post(`/notifications/${n.id}/read`); if (n.link) nav(n.link); else reload(); }}>
                  <p className="font-medium">{!n.is_read && <span className="mr-2 inline-block h-2 w-2 rounded-full bg-sky-500" />}{n.title}</p>
                  {n.message && <p className="text-sm text-slate-600">{n.message}</p>}
                  <p className="mt-1 text-xs text-slate-400">{fmtDateTime(n.created_at)}</p>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

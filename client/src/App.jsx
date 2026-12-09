import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth';
import Layout, { Logo } from './components/Layout';
import { Card, Spinner } from './components/ui';
import Login from './pages/Login';
import Profile, { ChangePasswordForm } from './pages/Profile';
import Dashboard from './pages/Dashboard';
import Items from './pages/Items';
import ItemDetail from './pages/ItemDetail';
import Receipts from './pages/Receipts';
import ReceiptForm from './pages/ReceiptForm';
import ReceiptDetail from './pages/ReceiptDetail';
import Issues from './pages/Issues';
import IssueForm from './pages/IssueForm';
import IssueDetail from './pages/IssueDetail';
import Catalog from './pages/Catalog';
import MyRequests from './pages/MyRequests';
import RequestReview from './pages/RequestReview';
import RequestDetail from './pages/RequestDetail';
import Adjustments from './pages/Adjustments';
import Documents from './pages/Documents';
import Reports from './pages/Reports';
import Notifications from './pages/Notifications';
import Settings from './pages/Settings';
import Periods from './pages/Periods';
import UsersPage from './pages/UsersPage';
import AuditPage from './pages/AuditPage';
import BackupPage from './pages/BackupPage';

function Guard({ roles, children }) {
  const { user } = useAuth();
  if (roles && !roles.includes(user.role)) {
    return <Card><p className="py-10 text-center text-slate-600">Anda tidak mempunyai kebenaran untuk mengakses halaman ini.</p></Card>;
  }
  return children;
}

const STAFF = ['ADMIN', 'PENYELARAS'];

export default function App() {
  const { user, refresh } = useAuth();
  if (user === undefined) return <Spinner label="Memuatkan GUAMSS e-STOR..." />;
  if (!user) return <Routes><Route path="*" element={<Login />} /></Routes>;
  if (user.must_change_password) {
    return (
      <div className="flex min-h-full items-center justify-center bg-navy-700 px-4 py-10">
        <div className="w-full max-w-md space-y-5">
          <div className="flex justify-center"><Logo /></div>
          <Card title="Tukar Kata Laluan"><ChangePasswordForm forced onDone={refresh} /></Card>
        </div>
      </div>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="profil" element={<Profile />} />
        <Route path="notifikasi" element={<Notifications />} />
        <Route path="katalog" element={<Guard roles={['PENGGUNA', 'PENYELARAS']}><Catalog /></Guard>} />
        <Route path="permohonan-saya" element={<MyRequests />} />
        <Route path="permohonan" element={<Guard roles={STAFF}><RequestReview /></Guard>} />
        <Route path="permohonan/:id" element={<RequestDetail />} />
        <Route path="stok" element={<Guard roles={STAFF}><Items /></Guard>} />
        <Route path="stok/:id" element={<Guard roles={STAFF}><ItemDetail /></Guard>} />
        <Route path="penerimaan" element={<Guard roles={STAFF}><Receipts /></Guard>} />
        <Route path="penerimaan/baru" element={<Guard roles={['PENYELARAS']}><ReceiptForm /></Guard>} />
        <Route path="penerimaan/:id" element={<Guard roles={STAFF}><ReceiptDetail /></Guard>} />
        <Route path="pengeluaran" element={<Guard roles={STAFF}><Issues /></Guard>} />
        <Route path="pengeluaran/baru" element={<Guard roles={['PENYELARAS']}><IssueForm /></Guard>} />
        <Route path="pengeluaran/:id" element={<IssueDetail />} />
        <Route path="pelarasan" element={<Guard roles={STAFF}><Adjustments /></Guard>} />
        <Route path="dokumen" element={<Guard roles={STAFF}><Documents /></Guard>} />
        <Route path="laporan" element={<Guard roles={STAFF}><Reports /></Guard>} />
        <Route path="tetapan" element={<Guard roles={STAFF}><Settings /></Guard>} />
        <Route path="tahun-kewangan" element={<Guard roles={STAFF}><Periods /></Guard>} />
        <Route path="pengguna" element={<Guard roles={['ADMIN']}><UsersPage /></Guard>} />
        <Route path="audit" element={<Guard roles={['ADMIN']}><AuditPage /></Guard>} />
        <Route path="sandaran" element={<Guard roles={['ADMIN']}><BackupPage /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

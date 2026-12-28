import { Suspense, lazy, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { refreshSession } from './lib/api';
import { selectIsAdmin } from './lib/authSlice';
import { BugSpinner } from './components/ui';

const Landing = lazy(() => import('./pages/Landing'));
const Login = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Login })));
const Register = lazy(() => import('./pages/Auth').then((m) => ({ default: m.Register })));
const AppShell = lazy(() => import('./components/AppShell'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Records = lazy(() => import('./pages/Records'));
const RecordForm = lazy(() => import('./pages/RecordForm'));
const RecordView = lazy(() => import('./pages/RecordView'));
const ReportPrint = lazy(() => import('./pages/ReportPrint'));
const Products = lazy(() => import('./pages/Products'));
const Team = lazy(() => import('./pages/Team'));
const Settings = lazy(() => import('./pages/Settings'));
const Customers = lazy(() => import('./pages/Customers'));
const CustomerView = lazy(() => import('./pages/CustomerView'));
const Invoices = lazy(() => import('./pages/Invoices'));
const InvoiceForm = lazy(() => import('./pages/InvoiceForm'));
const InvoiceView = lazy(() => import('./pages/InvoiceView'));
const Finance = lazy(() => import('./pages/Finance'));
const Messages = lazy(() => import('./pages/Messages'));
const Marketing = lazy(() => import('./pages/Marketing'));
const CampaignForm = lazy(() => import('./pages/CampaignForm'));
const PublicInvoice = lazy(() => import('./pages/PublicInvoice'));
const Unsubscribe = lazy(() => import('./pages/Unsubscribe'));
const NotFound = lazy(() => import('./pages/NotFound'));

function Protected({ children }) {
  const { status } = useSelector((s) => s.auth);
  const location = useLocation();
  if (status === 'booting') return <BugSpinner label="Securing session" className="min-h-screen" />;
  if (status !== 'authenticated') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

function GuestOnly({ children }) {
  const { status } = useSelector((s) => s.auth);
  if (status === 'authenticated') return <Navigate to="/app" replace />;
  return children;
}

/** Money, customers and marketing are for owners and administrators. The API enforces the same rule. */
function AdminOnly() {
  return useSelector(selectIsAdmin) ? <Outlet /> : <Navigate to="/app" replace />;
}

export default function App() {
  const dispatch = useDispatch();
  // Restore the session from the httpOnly refresh cookie on first load.
  useEffect(() => {
    refreshSession(dispatch);
  }, [dispatch]);

  return (
    <Suspense fallback={<BugSpinner className="min-h-screen" />}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
        <Route path="/app/records/:id/report" element={<Protected><ReportPrint /></Protected>} />
        <Route path="/app" element={<Protected><AppShell /></Protected>}>
          <Route index element={<Dashboard />} />
          <Route path="records" element={<Records />} />
          <Route path="records/new" element={<RecordForm />} />
          <Route path="records/:id" element={<RecordView />} />
          <Route path="records/:id/edit" element={<RecordForm />} />
          <Route path="products" element={<Products />} />
          <Route path="team" element={<Team />} />
          <Route path="settings" element={<Settings />} />
          <Route element={<AdminOnly />}>
            <Route path="customers" element={<Customers />} />
            <Route path="customers/:id" element={<CustomerView />} />
            <Route path="invoices" element={<Invoices />} />
            <Route path="invoices/new" element={<InvoiceForm key="new" />} />
            <Route path="invoices/:id" element={<InvoiceView />} />
            <Route path="invoices/:id/edit" element={<InvoiceForm key="edit" />} />
            <Route path="finance" element={<Finance />} />
            <Route path="messages" element={<Messages />} />
            <Route path="marketing" element={<Marketing />} />
            <Route path="marketing/campaigns/new" element={<CampaignForm key="new" />} />
            <Route path="marketing/campaigns/:id" element={<CampaignForm key="edit" />} />
          </Route>
        </Route>
        <Route path="/i/:token" element={<PublicInvoice />} />
        <Route path="/unsubscribe/:token" element={<Unsubscribe />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

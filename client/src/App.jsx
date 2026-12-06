import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './lib/auth.jsx';
import Layout from './components/Layout.jsx';
import LoginPage from './pages/LoginPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import ProgressPage from './pages/ProgressPage.jsx';
import CatalogPage from './pages/CatalogPage.jsx';
import CartPage from './pages/CartPage.jsx';
import OrdersPage from './pages/OrdersPage.jsx';
import ProgramsPage from './pages/ProgramsPage.jsx';
import MembersPage from './pages/MembersPage.jsx';
import StaffPage from './pages/StaffPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import AuditPage from './pages/AuditPage.jsx';

/** Renders the page only when `allowed` is true, otherwise sends the user to the dashboard. */
const Guard = ({ allowed, children }) => (allowed ? children : <Navigate to="/" replace />);

export default function App() {
  const { user, isMember, isStaff, isAdmin, canViewReports } = useAuth();

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<DashboardPage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="profile" element={<Guard allowed={isMember}><ProfilePage /></Guard>} />
        <Route path="progress" element={<Guard allowed={isMember}><ProgressPage /></Guard>} />
        <Route path="catalog" element={<Guard allowed={isMember}><CatalogPage /></Guard>} />
        <Route path="cart" element={<Guard allowed={isMember}><CartPage /></Guard>} />
        <Route path="programs" element={<Guard allowed={isStaff}><ProgramsPage /></Guard>} />
        <Route path="members" element={<Guard allowed={isStaff}><MembersPage /></Guard>} />
        <Route path="staff" element={<Guard allowed={isAdmin}><StaffPage /></Guard>} />
        <Route path="reports" element={<Guard allowed={canViewReports}><ReportsPage /></Guard>} />
        <Route path="audit" element={<Guard allowed={isAdmin}><AuditPage /></Guard>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

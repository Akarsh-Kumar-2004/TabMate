import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import AuthPage from './pages/AuthPage.jsx';
import GroupsPage from './pages/GroupsPage.jsx';
import GroupPage from './pages/GroupPage.jsx';
import ExpenseEditorPage from './pages/ExpenseEditorPage.jsx';
import ExpensePage from './pages/ExpensePage.jsx';
import ScanPage from './pages/ScanPage.jsx';
import BalancesPage from './pages/BalancesPage.jsx';
import SettlementsPage from './pages/SettlementsPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import { Empty, ListSkeleton } from './components/ui.jsx';

// Charts are only needed here, so they load on demand.
const DashboardPage = lazy(() => import('./pages/DashboardPage.jsx'));

function Protected({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="mx-auto max-w-xl p-6"><ListSkeleton /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route element={<Protected><AppLayout /></Protected>}>
        <Route index element={<GroupsPage />} />
        <Route path="dashboard" element={<Suspense fallback={<ListSkeleton />}><DashboardPage /></Suspense>} />
        <Route path="groups" element={<Navigate to="/" replace />} />
        <Route path="groups/:groupId" element={<GroupPage />} />
        <Route path="groups/:groupId/expenses/new" element={<ExpenseEditorPage />} />
        <Route path="expenses/:expenseId" element={<ExpensePage />} />
        <Route path="expenses/:expenseId/edit" element={<ExpenseEditorPage />} />
        <Route path="scan" element={<ScanPage />} />
        <Route path="balances" element={<BalancesPage />} />
        <Route path="settlements" element={<SettlementsPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="*" element={<Empty emoji="🧭" title="Page not found" text="That page does not exist." to="/" action="Go to your groups" />} />
      </Route>
    </Routes>
  );
}

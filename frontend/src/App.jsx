import { lazy, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { UserProvider, useUser } from './contexts/UserContext';
import { useUserColor } from './hooks/useUserColor';
import { TranslationProvider } from './contexts/TranslationContext';
import { BusinessProvider } from './contexts/BusinessContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import { hasModule } from './utils/modules';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Accounts = lazy(() => import('./pages/Accounts'));
const Transactions = lazy(() => import('./pages/Transactions'));
const Investments = lazy(() => import('./pages/Investments'));
const Debts = lazy(() => import('./pages/Debts'));
const Budgets = lazy(() => import('./pages/Budgets'));
const Forecasts = lazy(() => import('./pages/Forecasts'));
const Businesses = lazy(() => import('./pages/Businesses'));
const Profile = lazy(() => import('./pages/Profile'));
const PortfolioBuilder = lazy(() => import('./pages/PortfolioBuilder'));
const AdminAccess = lazy(() => import('./pages/AdminAccess'));
const Finances = lazy(() => import('./pages/Finances'));
const Reports = lazy(() => import('./pages/Reports'));
const BankCallback = lazy(() => import('./pages/BankCallback'));
const Conga = lazy(() => import('./pages/Conga'));

const ProtectedRoute = ({ children }) => {
  const { currentUser } = useUser();
  const { pathname } = useLocation();
  if (!currentUser) return <Navigate to="/login" replace />;

  // Todo es finanzas salvo lo que se diga aquí
  const module = pathname.startsWith('/conga')
    ? 'conga'
    : /^\/(profile|admin)/.test(pathname)
      ? null
      : 'finances';
  if (module && !hasModule(currentUser, module)) {
    return <Navigate to={hasModule(currentUser, 'conga') ? '/conga' : '/profile'} replace />;
  }
  return children;
};

function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/conga"
        element={
          <ProtectedRoute>
            <Layout>
              <Conga />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/accounts"
        element={
          <ProtectedRoute>
            <Layout>
              <Accounts />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/transactions"
        element={
          <ProtectedRoute>
            <Layout>
              <Transactions />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/investments"
        element={
          <ProtectedRoute>
            <Layout>
              <Investments />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/debts"
        element={
          <ProtectedRoute>
            <Layout>
              <Debts />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/portfolio-builder"
        element={
          <ProtectedRoute>
            <Layout>
              <PortfolioBuilder />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/finances"
        element={
          <ProtectedRoute>
            <Layout>
              <Finances />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/reports"
        element={
          <ProtectedRoute>
            <Layout>
              <Reports />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/budgets"
        element={
          <ProtectedRoute>
            <Layout>
              <Budgets />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/forecasts"
        element={
          <ProtectedRoute>
            <Layout>
              <Forecasts />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/businesses"
        element={
          <ProtectedRoute>
            <Layout>
              <Businesses />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/access"
        element={
          <ProtectedRoute>
            <Layout>
              <AdminAccess />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/bank-callback"
        element={
          <ProtectedRoute>
            <Layout>
              <BankCallback />
            </Layout>
          </ProtectedRoute>
        }
      />
      <Route
        path="/profile"
        element={
          <ProtectedRoute>
            <Layout>
              <Profile />
            </Layout>
          </ProtectedRoute>
        }
      />
    </Routes>
  );
}

function UserAppearanceSync() {
  useUserColor();
  const { currentUser } = useUser();
  const { setUiStyle } = useTheme();

  useEffect(() => {
    const queryStyle =
      typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('style') : null;
    if (!queryStyle && currentUser?.uiStyle) {
      setUiStyle(currentUser.uiStyle);
    }
  }, [currentUser?.uiStyle, setUiStyle]);

  return null;
}

function App() {
  return (
    <ThemeProvider>
      <UserProvider>
        <UserAppearanceSync />
        <TranslationProvider>
          <BusinessProvider>
            <Router>
              <AppRoutes />
            </Router>
          </BusinessProvider>
        </TranslationProvider>
      </UserProvider>
    </ThemeProvider>
  );
}

export default App;

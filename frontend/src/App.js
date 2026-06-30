import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { BrandingProvider } from './contexts/BrandingContext';
import { MenuProvider } from './contexts/MenuContext';
import './App.css';

import Layout from './components/Layout';
import Login from './pages/Login';
import EmptyPage from './pages/EmptyPage';

const Settings = lazy(() => import('./pages/Settings'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Expiring = lazy(() => import('./pages/Expiring'));
const ProjectInfo = lazy(() => import('./pages/ProjectInfo'));
const Employees = lazy(() => import('./pages/Employees'));
const Assets = lazy(() => import('./pages/Assets'));
const WorkOrders = lazy(() => import('./pages/WorkOrders'));
const Parts = lazy(() => import('./pages/Parts'));
const OrderTracking = lazy(() => import('./pages/OrderTracking'));
const PATTests = lazy(() => import('./pages/PATTests'));
const Tools = lazy(() => import('./pages/Tools'));
const Training = lazy(() => import('./pages/Training'));
const Reliability = lazy(() => import('./pages/Reliability'));

const LazyFallback = () => (
  <div className="flex items-center justify-center min-h-[60vh] text-zinc-500 text-sm uppercase tracking-wider">Loading…</div>
);

function ProtectedRoute({ children, requireSuperAdmin = false }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center min-h-screen bg-zinc-950 text-zinc-400">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  if (requireSuperAdmin && !user.is_super_admin) return <Navigate to="/" replace />;
  return children;
}

// The 12 menus rendered in the sidebar; each path maps to a real page.
const ROUTES = [
  { path: '/', label: 'Dashboard', component: Dashboard },
  { path: '/projects', label: 'Project Info', component: ProjectInfo },
  { path: '/employees', label: 'Employees', component: Employees },
  { path: '/assets', label: 'Assets', component: Assets },
  { path: '/work-orders', label: 'Work Orders', component: WorkOrders },
  { path: '/parts', label: 'Parts', component: Parts },
  { path: '/order-tracking', label: 'Order Tracking', component: OrderTracking },
  { path: '/pat-tests', label: 'PAT Test', component: PATTests },
  { path: '/tools', label: 'Tools', component: Tools },
  { path: '/training', label: 'Training Plan', component: Training },
  { path: '/reliability', label: 'Reliability', component: Reliability },
  { path: '/due-expiring', label: 'Due / Expiring', component: Expiring },
  { path: '/settings', label: 'Settings', component: Settings },
];

function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center min-h-screen bg-zinc-950 text-zinc-400">Loading...</div>;

  return (
    <Router>
      <BrandingProvider>
        <MenuProvider>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
          {ROUTES.map((r) => {
            const Page = r.component;
            const element = Page ? <Page /> : <EmptyPage title={r.label} />;
            const isSettings = r.path === '/settings';
            return (
              <Route key={r.path} path={r.path} element={
                <ProtectedRoute requireSuperAdmin={isSettings}>
                  <Layout>
                    <Suspense fallback={<LazyFallback />}>{element}</Suspense>
                  </Layout>
                </ProtectedRoute>
              } />
            );
          })}
        </Routes>
        </MenuProvider>
      </BrandingProvider>
    </Router>
  );
}

export default App;

import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { ListsProvider } from './contexts/ListsContext';
import { BrandingProvider } from './contexts/BrandingContext';
import { CustomFieldsProvider } from './contexts/CustomFieldsContext';
import './App.css';

import Layout from './components/Layout';

// Eagerly-loaded entry pages (small, used immediately)
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';

// Lazy-loaded modules for faster initial load
const Assets = lazy(() => import('./pages/Assets'));
const WorkOrders = lazy(() => import('./pages/WorkOrders'));
const Parts = lazy(() => import('./pages/Parts'));
const Tools = lazy(() => import('./pages/Tools'));
const Calibration = lazy(() => import('./pages/Calibration'));
const Training = lazy(() => import('./pages/Training'));
const Reports = lazy(() => import('./pages/Reports'));
const Settings = lazy(() => import('./pages/Settings'));
const Employees = lazy(() => import('./pages/Employees'));
const Projects = lazy(() => import('./pages/Projects'));
const OrderTracking = lazy(() => import('./pages/OrderTracking'));
const PATTests = lazy(() => import('./pages/PATTests'));
const Approvals = lazy(() => import('./pages/Approvals'));
const Reliability = lazy(() => import('./pages/Reliability'));
const ExpiringSoon = lazy(() => import('./pages/ExpiringSoon'));

const LazyFallback = () => (
  <div className="flex items-center justify-center min-h-[60vh] text-zinc-500 text-sm uppercase tracking-wider" data-testid="lazy-loading">
    Loading…
  </div>
);

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center min-h-screen bg-zinc-950 text-zinc-400">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center min-h-screen bg-zinc-950 text-zinc-400">Loading...</div>;

  const routes = [
    { path: '/', element: <Dashboard /> },
    { path: '/assets', element: <Assets /> },
    { path: '/work-orders', element: <WorkOrders /> },
    { path: '/parts', element: <Parts /> },
    { path: '/tools', element: <Tools /> },
    { path: '/employees', element: <Employees /> },
    { path: '/projects', element: <Projects /> },
    { path: '/order-tracking', element: <OrderTracking /> },
    { path: '/pat-tests', element: <PATTests /> },
    { path: '/calibration', element: <Calibration /> },
    { path: '/training', element: <Training /> },
    { path: '/approvals', element: <Approvals /> },
    { path: '/reliability', element: <Reliability /> },
    { path: '/expiring', element: <ExpiringSoon /> },
    { path: '/reports', element: <Reports /> },
    { path: '/settings', element: <Settings /> },
  ];

  return (
    <Router>
      <BrandingProvider>
        <ListsProvider>
          <CustomFieldsProvider>
            <Routes>
              <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
              {routes.map((r) => (
                <Route key={r.path} path={r.path} element={
                  <ProtectedRoute>
                    <Layout>
                      <Suspense fallback={<LazyFallback />}>{r.element}</Suspense>
                    </Layout>
                  </ProtectedRoute>
                } />
              ))}
            </Routes>
          </CustomFieldsProvider>
        </ListsProvider>
      </BrandingProvider>
    </Router>
  );
}

export default App;

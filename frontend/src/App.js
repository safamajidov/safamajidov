import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { BrandingProvider } from './contexts/BrandingContext';
import './App.css';

import Layout from './components/Layout';
import Login from './pages/Login';
import EmptyPage from './pages/EmptyPage';

const Settings = lazy(() => import('./pages/Settings'));
const ProjectInfo = lazy(() => import('./pages/ProjectInfo'));

const LazyFallback = () => (
  <div className="flex items-center justify-center min-h-[60vh] text-zinc-500 text-sm uppercase tracking-wider">Loading…</div>
);

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center min-h-screen bg-zinc-950 text-zinc-400">Loading...</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

// Exactly the 12 menus specified by the user — DB-backed but no module pages yet.
const MENUS = [
  { path: '/', label: 'Dashboard' },
  { path: '/projects', label: 'Project Info' },
  { path: '/employees', label: 'Employees' },
  { path: '/assets', label: 'Assets' },
  { path: '/work-orders', label: 'Work Orders' },
  { path: '/parts', label: 'Parts' },
  { path: '/order-tracking', label: 'Order Tracking' },
  { path: '/pat-tests', label: 'PAT Test' },
  { path: '/tools', label: 'Tools' },
  { path: '/training', label: 'Training Plan' },
  { path: '/reliability', label: 'Reliability' },
  { path: '/settings', label: 'Settings' }
];

function App() {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex items-center justify-center min-h-screen bg-zinc-950 text-zinc-400">Loading...</div>;

  return (
    <Router>
      <BrandingProvider>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
          {MENUS.map((m) => (
            <Route key={m.path} path={m.path} element={
              <ProtectedRoute>
                <Layout>
                  <Suspense fallback={<LazyFallback />}>
                    {m.path === '/settings' ? <Settings /> : <EmptyPage title={m.label} />}
                  </Suspense>
                </Layout>
              </ProtectedRoute>
            } />
          ))}
        </Routes>
      </BrandingProvider>
    </Router>
  );
}

export default App;

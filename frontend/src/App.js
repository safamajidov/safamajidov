import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './contexts/AuthContext';
import { ListsProvider } from './contexts/ListsContext';
import './App.css';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Assets from './pages/Assets';
import WorkOrders from './pages/WorkOrders';
import Parts from './pages/Parts';
import Tools from './pages/Tools';
import Calibration from './pages/Calibration';
import Training from './pages/Training';
import Reports from './pages/Reports';
import Settings from './pages/Settings';
import Employees from './pages/Employees';
import Projects from './pages/Projects';
import OrderTracking from './pages/OrderTracking';
import PATTests from './pages/PATTests';
import Approvals from './pages/Approvals';
import Reliability from './pages/Reliability';

import Layout from './components/Layout';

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
    { path: '/reports', element: <Reports /> },
    { path: '/settings', element: <Settings /> },
  ];

  return (
    <Router>
      <ListsProvider>
        <Routes>
          <Route path="/login" element={user ? <Navigate to="/" replace /> : <Login />} />
          {routes.map((r) => (
            <Route key={r.path} path={r.path} element={
              <ProtectedRoute><Layout>{r.element}</Layout></ProtectedRoute>
            } />
          ))}
        </Routes>
      </ListsProvider>
    </Router>
  );
}

export default App;

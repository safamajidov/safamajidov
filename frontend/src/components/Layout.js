import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useBranding } from '../contexts/BrandingContext';
import { Toaster } from 'sonner';
import * as PhosphorIcons from '@phosphor-icons/react';
import {
  House, Briefcase, Users, Package, ClipboardText, Wrench,
  ShoppingCart, Lightning, Toolbox, GraduationCap, ChartBar, Gear,
  SignOut, List as ListIcon, X, Bell
} from '@phosphor-icons/react';
import NotificationBell from './NotificationBell';
import ChatWidget from './ChatWidget';
import { useMenu } from '../contexts/MenuContext';

// Fallback static items used until /api/settings/menu-order resolves
const FALLBACK_ITEMS = [
  { path: '/', icon: House, label: 'Dashboard' },
  { path: '/projects', icon: Briefcase, label: 'Project Info' },
  { path: '/employees', icon: Users, label: 'Employees' },
  { path: '/assets', icon: Package, label: 'Assets' },
  { path: '/work-orders', icon: ClipboardText, label: 'Work Orders' },
  { path: '/parts', icon: Wrench, label: 'Parts' },
  { path: '/order-tracking', icon: ShoppingCart, label: 'Order Tracking' },
  { path: '/pat-tests', icon: Lightning, label: 'PAT Test' },
  { path: '/tools', icon: Toolbox, label: 'Tools' },
  { path: '/training', icon: GraduationCap, label: 'Training Plan' },
  { path: '/reliability', icon: ChartBar, label: 'Reliability' },
  { path: '/due-expiring', icon: Bell, label: 'Due / Expiring' },
  { path: '/settings', icon: Gear, label: 'Settings' }
];

function resolveIcon(name) {
  return (name && PhosphorIcons[name]) || ListIcon;
}

function Layout({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { branding } = useBranding();
  const { menus } = useMenu();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  // Resolve effective sidebar items: prefer MenuContext (db-driven); fall back to static list
  const items = menus.length > 0
    ? menus.map((m) => ({ path: m.path, label: m.label, icon: resolveIcon(m.icon) }))
    : FALLBACK_ITEMS.filter((m) => m.path !== '/settings' || user?.is_super_admin);

  const handleLogout = async () => { await logout(); navigate('/login'); };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <Toaster position="top-right" theme="dark" />

      <button
        onClick={() => setMobileMenuOpen(true)}
        className="lg:hidden fixed top-4 left-4 z-40 p-2 bg-zinc-900 border border-zinc-800"
        data-testid="mobile-menu-btn"
      >
        <ListIcon size={20} className="text-yellow-400" />
      </button>

      <aside className={`fixed top-0 left-0 h-full w-64 bg-zinc-950 border-r border-zinc-800 z-30 transform transition-transform lg:transform-none ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`} data-testid="sidebar">
        <div className="p-6 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {branding.logo_url ? <img src={branding.logo_url} alt="Logo" className="h-8 w-auto" loading="lazy" /> : null}
            <div>
              <h1 className="text-xl font-bold tracking-tight" style={{ color: branding.primary_color || '#facc15' }}>
                {branding.site_name || 'CMMS'}
              </h1>
              <p className="text-xs text-zinc-500 uppercase tracking-wider mt-1">{branding.company_name || 'GLENSOL'}</p>
            </div>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden text-zinc-400"><X size={20} /></button>
        </div>

        <nav className="p-2 overflow-y-auto" style={{ maxHeight: 'calc(100vh - 180px)' }}>
          {items.map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.path;
            return (
              <button
                key={item.path}
                onClick={() => { navigate(item.path); setMobileMenuOpen(false); }}
                data-testid={`nav-${item.path === '/' ? 'dashboard' : item.path.slice(1)}`}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm transition-colors ${
                  active ? 'bg-yellow-400/10 text-yellow-400 border-l-2 border-yellow-400' : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                }`}
              >
                <Icon size={18} weight={active ? 'fill' : 'regular'} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="absolute bottom-0 left-0 right-0 p-3 border-t border-zinc-800 bg-zinc-950">
          <div className="flex items-center justify-between px-2 py-2">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate" data-testid="user-name">{user?.first_name || 'User'} {user?.last_name || ''}</p>
              <p className="text-[10px] uppercase tracking-wider text-zinc-500" data-testid="user-role">{user?.role}</p>
            </div>
            <button onClick={handleLogout} className="p-2 text-zinc-400 hover:text-red-400" data-testid="logout-btn"><SignOut size={16} /></button>
          </div>
        </div>
      </aside>

      <div className="lg:ml-64 p-6 lg:p-10">
        <div className="max-w-[1600px] mx-auto">
          <div className="flex items-center justify-end mb-4 -mt-2" data-testid="topbar">
            <NotificationBell />
          </div>
          {children}
        </div>
      </div>
      <ChatWidget />
    </div>
  );
}

export default Layout;

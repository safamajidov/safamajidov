import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { 
  House, 
  Package, 
  ClipboardText, 
  Wrench, 
  Toolbox, 
  GraduationCap, 
  ChartLine, 
  FileText, 
  Gear,
  SignOut,
  Bell,
  Globe
} from '@phosphor-icons/react';

function Layout({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const { t, i18n } = useTranslation();

  const menuItems = [
    { path: '/', icon: House, label: t('dashboard') },
    { path: '/assets', icon: Package, label: t('assets') },
    { path: '/work-orders', icon: ClipboardText, label: t('workOrders') },
    { path: '/parts', icon: Wrench, label: t('parts') },
    { path: '/tools', icon: Toolbox, label: t('tools') },
    { path: '/calibration', icon: ChartLine, label: t('calibration') },
    { path: '/training', icon: GraduationCap, label: t('training') },
    { path: '/reports', icon: FileText, label: t('reports') },
    { path: '/settings', icon: Gear, label: t('settings') },
  ];

  const changeLanguage = (lng) => {
    i18n.changeLanguage(lng);
  };

  return (
    <div className="App">
      {/* Sidebar */}
      <div className="sidebar">
        <div className="p-6 border-b border-zinc-800">
          <h1 className="text-xl font-bold text-yellow-400 tracking-tight">CMMS</h1>
          <p className="text-xs text-zinc-500 uppercase tracking-wider mt-1">Maintenance System</p>
        </div>

        <nav className="flex-1 p-4" data-testid="sidebar-nav">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            
            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm transition-colors duration-150 ${
                  isActive 
                    ? 'bg-yellow-400 text-black font-semibold' 
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                }`}
                data-testid={`nav-${item.path.slice(1) || 'dashboard'}`}
              >
                <Icon size={20} weight="regular" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-zinc-800">
          <div className="text-xs text-zinc-500 mb-2">
            <p className="font-semibold text-zinc-300">{user?.first_name} {user?.last_name}</p>
            <p className="uppercase tracking-wider mt-0.5">{user?.role}</p>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-zinc-400 hover:text-red-400 hover:bg-zinc-800 transition-colors duration-150"
            data-testid="logout-btn"
          >
            <SignOut size={18} />
            <span>{t('logout')}</span>
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div className="main-content">
        {/* Header */}
        <div className="header">
          <div>
            <h2 className="text-lg font-semibold tracking-tight">
              {menuItems.find(item => item.path === location.pathname)?.label || 'CMMS'}
            </h2>
          </div>

          <div className="flex items-center gap-4">
            {/* Language Switcher */}
            <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 px-3 py-1.5" data-testid="language-switcher">
              <Globe size={16} className="text-zinc-400" />
              <select
                value={i18n.language}
                onChange={(e) => changeLanguage(e.target.value)}
                className="bg-transparent text-sm text-zinc-300 focus:outline-none cursor-pointer uppercase"
              >
                <option value="az">AZ</option>
                <option value="en">EN</option>
                <option value="ru">RU</option>
              </select>
            </div>

            {/* Notifications */}
            <button className="p-2 text-zinc-400 hover:text-zinc-100 transition-colors" data-testid="notifications-btn">
              <Bell size={20} />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="content">
          {children}
        </div>
      </div>
    </div>
  );
}

export default Layout;

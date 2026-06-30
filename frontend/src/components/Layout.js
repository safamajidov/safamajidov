import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useBranding } from '../contexts/BrandingContext';
import { useTranslation } from 'react-i18next';
import { Toaster } from 'sonner';
import { useNotificationWebSocket } from '../hooks/useNotificationWebSocket';
import ChatWidget from './ChatWidget';
import { 
  House, Package, ClipboardText, Wrench, Toolbox, GraduationCap, 
  ChartLine, FileText, Gear, SignOut, Bell, Globe, Users, 
  Briefcase, ShoppingCart, Lightning, ChartBar, CheckSquare, List as ListIcon, X, Hourglass
} from '@phosphor-icons/react';

function Layout({ children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout, api } = useAuth();
  const { branding } = useBranding();
  const { t, i18n } = useTranslation();
  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [menuConfig, setMenuConfig] = useState({ order: null, hidden: [] });

  // WebSocket real-time notifications (with polling fallback)
  useNotificationWebSocket((newNotif) => {
    setNotifications((prev) => [newNotif, ...prev].slice(0, 100));
  });

  useEffect(() => {
    if (!user) return;
    loadNotifications();
    loadMenuConfig();
    const interval = setInterval(loadNotifications, 30000);
    return () => clearInterval(interval);
  }, [user]);

  useEffect(() => { setMobileMenuOpen(false); }, [location.pathname]);

  const loadNotifications = async () => {
    try {
      const { data } = await api.get('/api/notifications');
      setNotifications(data);
    } catch (e) { console.warn('Failed to load notifications', e); }
  };

  const loadMenuConfig = async () => {
    try {
      const { data } = await api.get('/api/settings/menu-order');
      setMenuConfig({ order: data.order || null, hidden: data.hidden || [] });
    } catch (e) { console.warn('Failed to load menu config', e); }
  };

  const markAllRead = async () => {
    try {
      await api.put('/api/notifications/mark-all-read');
      loadNotifications();
    } catch (e) { console.warn('Failed to mark all read', e); }
  };

  const handleNotifClick = async (n) => {
    if (!n.read) {
      try { await api.put(`/api/notifications/${n.notification_id}/read`); } catch (e) { console.warn('Failed to mark notif read', e); }
    }
    if (n.link) navigate(n.link);
    setNotifOpen(false);
    loadNotifications();
  };

  const unreadCount = notifications.filter(n => !n.read).length;

  const baseMenuItems = useMemo(() => [
    { path: '/', icon: House, label: t('dashboard') },
    { path: '/assets', icon: Package, label: t('assets') },
    { path: '/work-orders', icon: ClipboardText, label: t('workOrders') },
    { path: '/parts', icon: Wrench, label: t('parts') },
    { path: '/tools', icon: Toolbox, label: t('tools') },
    { path: '/employees', icon: Users, label: t('employees') },
    { path: '/projects', icon: Briefcase, label: t('projectInfo') || t('projects') || 'Project Info' },
    { path: '/order-tracking', icon: ShoppingCart, label: t('orderTracking') },
    { path: '/pat-tests', icon: Lightning, label: t('patTests') },
    { path: '/calibration', icon: ChartLine, label: t('calibration') },
    { path: '/training', icon: GraduationCap, label: t('training') },
    { path: '/expiring', icon: Hourglass, label: t('expiringSoon') || 'Due / Expiring' },
    { path: '/approvals', icon: CheckSquare, label: t('approvals') || 'Approvals' },
    { path: '/reliability', icon: ChartBar, label: t('reliability') },
    { path: '/reports', icon: FileText, label: t('reports') },
    { path: '/settings', icon: Gear, label: t('settings') },
  ], [t]);

  // Apply admin-configured order and hidden flags
  const menuItems = useMemo(() => {
    const map = new Map(baseMenuItems.map((m) => [m.path, m]));
    const hidden = new Set(menuConfig.hidden || []);
    // Settings is only visible to Admin (and never hidden via this setting for safety)
    if (user?.role !== 'Admin') hidden.add('/settings');

    let ordered = [];
    if (Array.isArray(menuConfig.order) && menuConfig.order.length > 0) {
      menuConfig.order.forEach((p) => { if (map.has(p) && !hidden.has(p)) ordered.push(map.get(p)); });
      baseMenuItems.forEach((m) => {
        if (!menuConfig.order.includes(m.path) && !hidden.has(m.path)) ordered.push(m);
      });
    } else {
      ordered = baseMenuItems.filter((m) => !hidden.has(m.path));
    }
    return ordered;
  }, [baseMenuItems, menuConfig, user]);

  const currentTitle = menuItems.find(item => item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path))?.label || 'CMMS';

  return (
    <div className="App">
      <Toaster position="top-right" theme="dark" />
      
      {/* Mobile menu overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 bg-black/70 z-40 lg:hidden" onClick={() => setMobileMenuOpen(false)} />
      )}
      
      {/* Sidebar */}
      <div className={`sidebar ${mobileMenuOpen ? 'mobile-open' : ''}`} data-testid="sidebar">
        <div className="p-6 border-b border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {branding.logo_url ? (
              <img src={branding.logo_url} alt="Logo" className="h-8 w-auto" loading="lazy" data-testid="sidebar-logo" />
            ) : null}
            <div>
              <h1 className="text-xl font-bold tracking-tight" style={{ color: branding.primary_color || '#facc15' }} data-testid="sidebar-site-name">{branding.site_name || 'CMMS'}</h1>
              <p className="text-xs text-zinc-500 uppercase tracking-wider mt-1">{branding.company_name || 'GLENSOL'}</p>
            </div>
          </div>
          <button onClick={() => setMobileMenuOpen(false)} className="lg:hidden text-zinc-400">
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 p-3 overflow-y-auto" data-testid="sidebar-nav">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
            return (
              <button
                key={item.path}
                onClick={() => navigate(item.path)}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm transition-colors duration-150 mb-0.5 ${
                  isActive 
                    ? 'bg-yellow-400 text-black font-semibold' 
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                }`}
                data-testid={`nav-${item.path.slice(1) || 'dashboard'}`}
              >
                <Icon size={18} weight="regular" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-zinc-800">
          <div className="text-xs text-zinc-500 mb-2">
            <p className="font-semibold text-zinc-300 truncate">{user?.first_name} {user?.last_name}</p>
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

      <div className="main-content">
        <div className="header">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileMenuOpen(true)} className="lg:hidden text-zinc-400 p-1" data-testid="mobile-menu-btn">
              <ListIcon size={24} />
            </button>
            <h2 className="text-lg font-semibold tracking-tight">{currentTitle}</h2>
          </div>

          <div className="flex items-center gap-2 md:gap-4">
            <div className="hidden sm:flex items-center gap-2 bg-zinc-900 border border-zinc-800 px-3 py-1.5" data-testid="language-switcher">
              <Globe size={16} className="text-zinc-400" />
              <select
                value={i18n.language}
                onChange={(e) => i18n.changeLanguage(e.target.value)}
                className="bg-transparent text-sm text-zinc-300 focus:outline-none cursor-pointer uppercase"
              >
                <option value="az">AZ</option>
                <option value="en">EN</option>
                <option value="ru">RU</option>
              </select>
            </div>

            <div className="relative">
              <button 
                className="relative p-2 text-zinc-400 hover:text-zinc-100 transition-colors" 
                onClick={() => setNotifOpen(!notifOpen)}
                data-testid="notifications-bell"
              >
                <Bell size={20} />
                {unreadCount > 0 && (
                  <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs px-1.5 py-0.5 font-mono min-w-[18px] text-center">
                    {unreadCount}
                  </span>
                )}
              </button>
              {notifOpen && (
                <div className="absolute right-0 top-full mt-2 w-80 sm:w-96 bg-zinc-900 border border-zinc-800 shadow-xl max-h-96 overflow-y-auto z-50" data-testid="notifications-dropdown">
                  <div className="p-3 border-b border-zinc-800 flex items-center justify-between sticky top-0 bg-zinc-900">
                    <h3 className="font-semibold text-sm uppercase tracking-wider">{t('notifications')}</h3>
                    <button
                      onClick={markAllRead}
                      disabled={unreadCount === 0}
                      className={`text-xs ${unreadCount > 0 ? 'text-yellow-400 hover:underline' : 'text-zinc-600 cursor-not-allowed'}`}
                      data-testid="notifications-mark-all-read"
                    >
                      Mark all read
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="p-6 text-zinc-500 text-sm text-center">{t('noNotifications')}</p>
                  ) : (
                    notifications.map((n, idx) => (
                      <div
                        key={n.notification_id || idx}
                        data-testid={`notification-item-${n.notification_id || idx}`}
                        className={`w-full text-left p-3 border-b border-zinc-800 hover:bg-zinc-800 transition-colors ${!n.read ? 'border-l-2 border-l-yellow-400' : ''}`}
                      >
                        <button onClick={() => handleNotifClick(n)} className="w-full text-left flex items-start gap-2">
                          <div className={`mt-1 w-2 h-2 ${
                            n.severity === 'danger' ? 'bg-red-500' : 
                            n.severity === 'warning' ? 'bg-yellow-500' : 'bg-blue-500'
                          }`}></div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold truncate">{n.title}</p>
                            <p className="text-xs text-zinc-400 mt-1 line-clamp-2">{n.message}</p>
                            <p className="text-xs text-zinc-600 mt-1 font-mono">{(n.created_at || '').slice(0, 19)}</p>
                          </div>
                        </button>
                        {!n.read && (
                          <button
                            onClick={async (e) => { e.stopPropagation(); try { await api.put(`/api/notifications/${n.notification_id}/read`); loadNotifications(); } catch (err) { console.warn('Mark read failed', err); } }}
                            className="mt-2 text-[10px] text-yellow-400 hover:underline uppercase tracking-wider"
                            data-testid={`notification-mark-read-${n.notification_id || idx}`}
                          >
                            Mark as read
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="content">{children}</div>
      </div>
      <ChatWidget />
    </div>
  );
}

export default Layout;

/**
 * Sidebar menu configuration loaded from /api/settings/menu-order.
 * Resolves: order, hidden flags, custom labels & icons, and admin-added menus.
 * All settings-page edits update this context live (call reload()).
 */
import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useAuth } from './AuthContext';

const MenuContext = createContext({ menus: [], loaded: false, reload: () => {} });

export function MenuProvider({ children }) {
  const { api, user } = useAuth();
  const [menus, setMenus] = useState([]);
  const [loaded, setLoaded] = useState(false);

  const reload = useCallback(async () => {
    if (!user) {
      setMenus([]);
      setLoaded(true);
      return;
    }
    try {
      const { data } = await api.get('/api/settings/menu-order');
      const list = (data && data.menus) || [];
      // Always hide Settings unless current user is Super-Admin
      const filtered = list.filter((m) => {
        if (m.hidden) return false;
        if (m.path === '/settings' && !user.is_super_admin) return false;
        return true;
      });
      setMenus(filtered);
    } catch {
      setMenus([]);
    } finally {
      setLoaded(true);
    }
  }, [api, user]);

  useEffect(() => { reload(); }, [reload]);

  return (
    <MenuContext.Provider value={{ menus, loaded, reload }}>
      {children}
    </MenuContext.Provider>
  );
}

export const useMenu = () => useContext(MenuContext);

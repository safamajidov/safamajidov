import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';

const ListsContext = React.createContext({});

export function ListsProvider({ children }) {
  const { api, user } = useAuth();
  const [lists, setLists] = useState({});

  useEffect(() => {
    if (user) loadLists();
    // eslint-disable-next-line
  }, [user]);

  const loadLists = async () => {
    try {
      const { data } = await api.get('/api/lists');
      const map = {};
      data.forEach((l) => { map[l.list_id] = l.values || []; });
      setLists(map);
    } catch (e) {
      console.error('Failed to load lists:', e);
    }
  };

  return (
    <ListsContext.Provider value={{ lists, refresh: loadLists }}>
      {children}
    </ListsContext.Provider>
  );
}

export const useLists = () => React.useContext(ListsContext);

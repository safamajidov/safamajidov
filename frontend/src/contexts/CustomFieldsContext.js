import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';

const CustomFieldsContext = createContext({ byResource: {}, reload: () => {} });

export function CustomFieldsProvider({ children }) {
  const { user, api } = useAuth();
  const [byResource, setByResource] = useState({});

  const reload = useCallback(async () => {
    if (!user) return;
    try {
      const { data } = await api.get('/api/custom-fields');
      setByResource(data || {});
    } catch (e) { console.warn('custom_fields load failed', e); }
  }, [api, user]);

  useEffect(() => { reload(); }, [reload]);

  return <CustomFieldsContext.Provider value={{ byResource, reload }}>{children}</CustomFieldsContext.Provider>;
}

export const useCustomFields = (resourceType) => {
  const ctx = useContext(CustomFieldsContext);
  return {
    fields: ctx.byResource?.[resourceType] || [],
    reload: ctx.reload,
    all: ctx.byResource
  };
};

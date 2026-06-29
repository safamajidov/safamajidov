import React, { createContext, useContext, useEffect, useState } from 'react';
import axios from 'axios';

const DEFAULT_BRANDING = {
  site_name: 'CMMS',
  company_name: 'GLENSOL',
  logo_url: '',
  tagline: 'Maintenance System',
  primary_color: '#facc15',
  login_title: 'CMMS',
  login_subtitle: 'GLENSOL Maintenance System',
  login_show_default_credentials: false,
  login_background_url: ''
};

const BrandingContext = createContext({ branding: DEFAULT_BRANDING, reload: () => {} });

export function BrandingProvider({ children }) {
  const [branding, setBranding] = useState(DEFAULT_BRANDING);

  const reload = async () => {
    try {
      const base = process.env.REACT_APP_BACKEND_URL || '';
      const { data } = await axios.get(`${base}/api/settings/branding`, { withCredentials: true });
      if (data && typeof data === 'object') setBranding({ ...DEFAULT_BRANDING, ...data });
    } catch (e) {
      console.warn('Branding load failed, using defaults', e);
    }
  };

  useEffect(() => { reload(); }, []);

  useEffect(() => {
    // Update document title
    if (branding.site_name) document.title = `${branding.site_name} — ${branding.company_name || ''}`.trim();
  }, [branding]);

  return (
    <BrandingContext.Provider value={{ branding, reload }}>
      {children}
    </BrandingContext.Provider>
  );
}

export const useBranding = () => useContext(BrandingContext);

import React from 'react';
import { useTranslation } from 'react-i18next';

function Settings() {
  const { t } = useTranslation();
  
  return (
    <div className="space-y-6" data-testid="settings-page">
      <h1 className="text-2xl font-bold tracking-tight">{t('settings')}</h1>
      <div className="card p-6">
        <p className="text-zinc-400">Settings module coming soon...</p>
      </div>
    </div>
  );
}

export default Settings;

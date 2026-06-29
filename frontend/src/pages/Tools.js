import React from 'react';
import { useTranslation } from 'react-i18next';

function Tools() {
  const { t } = useTranslation();
  
  return (
    <div className="space-y-6" data-testid="tools-page">
      <h1 className="text-2xl font-bold tracking-tight">{t('tools')}</h1>
      <div className="card p-6">
        <p className="text-zinc-400">Tools module coming soon...</p>
      </div>
    </div>
  );
}

export default Tools;

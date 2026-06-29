import React from 'react';
import { useTranslation } from 'react-i18next';

function Training() {
  const { t } = useTranslation();
  
  return (
    <div className="space-y-6" data-testid="training-page">
      <h1 className="text-2xl font-bold tracking-tight">{t('training')}</h1>
      <div className="card p-6">
        <p className="text-zinc-400">Training module coming soon...</p>
      </div>
    </div>
  );
}

export default Training;

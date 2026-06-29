import React from 'react';
import { useTranslation } from 'react-i18next';

function Calibration() {
  const { t } = useTranslation();
  
  return (
    <div className="space-y-6" data-testid="calibration-page">
      <h1 className="text-2xl font-bold tracking-tight">{t('calibration')}</h1>
      <div className="card p-6">
        <p className="text-zinc-400">Calibration module coming soon...</p>
      </div>
    </div>
  );
}

export default Calibration;

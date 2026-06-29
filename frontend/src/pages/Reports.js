import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { FileArrowDown } from '@phosphor-icons/react';

function Reports() {
  const { api } = useAuth();
  const { t } = useTranslation();

  const downloadReport = async (type) => {
    try {
      const response = await api.get(`/api/reports/${type}/csv`, {
        responseType: 'blob'
      });
      
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${type}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      console.error('Failed to download report:', error);
    }
  };

  return (
    <div className="space-y-6" data-testid="reports-page">
      <h1 className="text-2xl font-bold tracking-tight">{t('reports')}</h1>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="card p-6">
          <h3 className="text-lg font-semibold mb-2">Work Orders Report</h3>
          <p className="text-sm text-zinc-400 mb-4">Export all work orders to CSV</p>
          <button 
            onClick={() => downloadReport('work-orders')} 
            className="btn-secondary flex items-center gap-2 w-full justify-center"
            data-testid="export-work-orders-btn"
          >
            <FileArrowDown size={18} />
            {t('export')}
          </button>
        </div>

        <div className="card p-6">
          <h3 className="text-lg font-semibold mb-2">Assets Report</h3>
          <p className="text-sm text-zinc-400 mb-4">Export all assets to CSV</p>
          <button 
            onClick={() => downloadReport('assets')} 
            className="btn-secondary flex items-center gap-2 w-full justify-center"
            data-testid="export-assets-btn"
          >
            <FileArrowDown size={18} />
            {t('export')}
          </button>
        </div>
      </div>
    </div>
  );
}

export default Reports;

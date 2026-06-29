import React from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { FileArrowDown, FileCsv, FilePdf, FileXls } from '@phosphor-icons/react';

const RESOURCES = [
  { key: 'work-orders', label: 'Work Orders' },
  { key: 'assets', label: 'Assets' },
  { key: 'parts', label: 'Parts' },
  { key: 'employees', label: 'Employees' },
  { key: 'projects', label: 'Projects' },
  { key: 'order-tracking', label: 'Order Tracking' },
  { key: 'pat-tests', label: 'PAT Tests' },
  { key: 'training', label: 'Training' },
  { key: 'calibration', label: 'Calibration' },
  { key: 'audit-log', label: 'Audit Log' }
];

function Reports() {
  const { api } = useAuth();
  const { t } = useTranslation();

  const download = async (resource, format) => {
    try {
      const ext = format === 'xlsx' ? 'xlsx' : format;
      const response = await api.get(`/api/reports/${resource}/${format}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `${resource}.${ext}`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (err) {
      alert('Download failed');
    }
  };

  return (
    <div className="space-y-6" data-testid="reports-page">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('reports')}</h1>
        <p className="text-sm text-zinc-400 mt-1">Export data to CSV, Excel, or PDF</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {RESOURCES.map((r) => (
          <div key={r.key} className="card p-6" data-testid={`report-card-${r.key}`}>
            <h3 className="text-base font-semibold mb-1">{r.label}</h3>
            <p className="text-xs text-zinc-500 mb-4 uppercase tracking-wider">Export {r.label}</p>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => download(r.key, 'csv')} className="btn-secondary flex items-center justify-center gap-1 text-xs py-2" data-testid={`export-${r.key}-csv`}>
                <FileCsv size={16} /> CSV
              </button>
              <button onClick={() => download(r.key, 'xlsx')} className="btn-secondary flex items-center justify-center gap-1 text-xs py-2" data-testid={`export-${r.key}-xlsx`}>
                <FileXls size={16} /> Excel
              </button>
              <button onClick={() => download(r.key, 'pdf')} className="btn-secondary flex items-center justify-center gap-1 text-xs py-2" data-testid={`export-${r.key}-pdf`}>
                <FilePdf size={16} /> PDF
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default Reports;

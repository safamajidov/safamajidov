import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { ClipboardText, Package, Wrench, Warning, CheckCircle } from '@phosphor-icons/react';

function Dashboard() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [stats, setStats] = useState(null);
  const [recentActivity, setRecentActivity] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      const [statsRes, activityRes] = await Promise.all([
        api.get('/api/dashboard/stats'),
        api.get('/api/dashboard/recent-activity')
      ]);
      setStats(statsRes.data);
      setRecentActivity(activityRes.data.recent_work_orders || []);
    } catch (error) {
      console.error('Failed to load dashboard data:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="text-zinc-400">{t('loading')}</div>;
  }

  return (
    <div className="space-y-6" data-testid="dashboard">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Open Work Orders */}
        <div className={`stat-card ${stats?.work_orders?.open > 10 ? 'warning' : ''}`} data-testid="open-wo-card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-zinc-400 mb-2">{t('openWorkOrders')}</p>
              <p className="text-3xl font-mono font-bold">{stats?.work_orders?.open || 0}</p>
            </div>
            <ClipboardText size={32} className="text-zinc-600" weight="duotone" />
          </div>
        </div>

        {/* In Progress */}
        <div className="stat-card" data-testid="in-progress-card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-zinc-400 mb-2">{t('inProgressWorkOrders')}</p>
              <p className="text-3xl font-mono font-bold">{stats?.work_orders?.in_progress || 0}</p>
            </div>
            <CheckCircle size={32} className="text-zinc-600" weight="duotone" />
          </div>
        </div>

        {/* Low Stock Parts */}
        <div className={`stat-card ${stats?.parts?.low_stock > 0 ? 'danger' : ''}`} data-testid="low-stock-card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-zinc-400 mb-2">{t('lowStockParts')}</p>
              <p className="text-3xl font-mono font-bold text-red-400">{stats?.parts?.low_stock || 0}</p>
            </div>
            <Warning size={32} className="text-red-600" weight="duotone" />
          </div>
        </div>

        {/* Critical Assets */}
        <div className="stat-card" data-testid="critical-assets-card">
          <div className="flex items-start justify-between">
            <div>
              <p className="text-xs uppercase tracking-wider text-zinc-400 mb-2">{t('criticalAssets')}</p>
              <p className="text-3xl font-mono font-bold">{stats?.assets?.critical || 0}</p>
            </div>
            <Package size={32} className="text-zinc-600" weight="duotone" />
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="card p-6" data-testid="recent-activity">
        <h2 className="text-lg font-semibold mb-4 tracking-tight">{t('recentActivity')}</h2>
        
        {recentActivity.length === 0 ? (
          <p className="text-zinc-500 text-sm">{t('noData')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('workOrderNumber')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('workTitle')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('maintenanceType')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('priority')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {recentActivity.slice(0, 10).map((wo) => (
                  <tr key={wo.work_order_no} className="table-row">
                    <td className="py-2 px-3 font-mono">{wo.work_order_no}</td>
                    <td className="py-2 px-3">{wo.work_title}</td>
                    <td className="py-2 px-3">
                      <span className="text-xs px-2 py-1 bg-zinc-800 text-zinc-300">
                        {wo.maintenance_type}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <span className={`text-xs px-2 py-1 ${
                        wo.priority === 'Critical' ? 'bg-red-500/20 text-red-400' :
                        wo.priority === 'High' ? 'bg-yellow-500/20 text-yellow-400' :
                        'bg-zinc-800 text-zinc-300'
                      }`}>
                        {wo.priority}
                      </span>
                    </td>
                    <td className="py-2 px-3">
                      <span className={`text-xs px-2 py-1 ${
                        wo.wo_status === 'Completed' ? 'bg-green-500/20 text-green-400' :
                        wo.wo_status === 'In Progress' ? 'bg-blue-500/20 text-blue-400' :
                        'bg-zinc-800 text-zinc-300'
                      }`}>
                        {wo.wo_status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default Dashboard;

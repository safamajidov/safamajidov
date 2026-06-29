import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Funnel } from '@phosphor-icons/react';

function WorkOrders() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [workOrders, setWorkOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');

  useEffect(() => {
    loadWorkOrders();
  }, [statusFilter]);

  const loadWorkOrders = async () => {
    try {
      const url = statusFilter ? `/api/work-orders?status=${statusFilter}` : '/api/work-orders';
      const { data } = await api.get(url);
      setWorkOrders(data);
    } catch (error) {
      console.error('Failed to load work orders:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="text-zinc-400">{t('loading')}</div>;
  }

  const statuses = ['Open', 'In Progress', 'Completed', 'Closed'];

  return (
    <div className="space-y-6" data-testid="work-orders-page">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('workOrders')}</h1>
          <p className="text-sm text-zinc-400 mt-1">{workOrders.length} {t('workOrders').toLowerCase()}</p>
        </div>
        <button className="btn-primary flex items-center gap-2" data-testid="create-work-order-btn">
          <Plus size={18} weight="bold" />
          {t('createWorkOrder')}
        </button>
      </div>

      {/* Status Filter */}
      <div className="flex items-center gap-3">
        <Funnel size={18} className="text-zinc-400" />
        <div className="flex gap-2">
          <button
            onClick={() => setStatusFilter('')}
            className={`px-3 py-1.5 text-sm transition-colors ${
              statusFilter === '' ? 'bg-yellow-400 text-black font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            All
          </button>
          {statuses.map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 text-sm transition-colors ${
                statusFilter === status ? 'bg-yellow-400 text-black font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {/* Work Orders Table */}
      <div className="card p-6">
        {workOrders.length === 0 ? (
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
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('assignedTo')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {workOrders.map((wo) => (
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
                    <td className="py-2 px-3 text-zinc-400">{wo.assigned_to || '-'}</td>
                    <td className="py-2 px-3">
                      <span className={`text-xs px-2 py-1 ${
                        wo.wo_status === 'Completed' ? 'bg-green-500/20 text-green-400' :
                        wo.wo_status === 'In Progress' ? 'bg-blue-500/20 text-blue-400' :
                        wo.wo_status === 'Closed' ? 'bg-zinc-700 text-zinc-300' :
                        'bg-zinc-800 text-zinc-300'
                      }`}>
                        {wo.wo_status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button className="p-1.5 text-zinc-400 hover:text-yellow-400 transition-colors" data-testid={`edit-wo-${wo.work_order_no}`}>
                        <Pencil size={16} />
                      </button>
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

export default WorkOrders;

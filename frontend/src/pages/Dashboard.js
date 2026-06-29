import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { ClipboardText, Package, Wrench, Warning, CheckCircle, Lightning, Users } from '@phosphor-icons/react';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, LineChart, Line, Legend } from 'recharts';

const PIE_COLORS = ['#facc15', '#3b82f6', '#10b981', '#ef4444', '#a855f7'];

function Dashboard() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [stats, setStats] = useState(null);
  const [recent, setRecent] = useState([]);
  const [byType, setByType] = useState([]);
  const [byStatus, setByStatus] = useState([]);
  const [trend, setTrend] = useState([]);
  const [byCrit, setByCrit] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);

  const load = async () => {
    try {
      const [s, r, t1, t2, t3, t4] = await Promise.all([
        api.get('/api/dashboard/stats'),
        api.get('/api/dashboard/recent-activity'),
        api.get('/api/dashboard/charts/work-orders-by-type'),
        api.get('/api/dashboard/charts/work-orders-by-status'),
        api.get('/api/dashboard/charts/work-orders-trend'),
        api.get('/api/dashboard/charts/assets-by-criticality')
      ]);
      setStats(s.data);
      setRecent(r.data.recent_work_orders || []);
      setByType(t1.data); setByStatus(t2.data); setTrend(t3.data); setByCrit(t4.data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  const kpis = [
    { label: t('openWorkOrders'), value: stats?.work_orders?.open || 0, icon: ClipboardText, warning: stats?.work_orders?.open > 10 },
    { label: t('inProgressWorkOrders'), value: stats?.work_orders?.in_progress || 0, icon: CheckCircle },
    { label: t('overdueWorkOrders'), value: stats?.work_orders?.overdue || 0, icon: Warning, danger: stats?.work_orders?.overdue > 0 },
    { label: t('lowStockParts'), value: stats?.parts?.low_stock || 0, icon: Wrench, danger: stats?.parts?.low_stock > 0 },
    { label: t('criticalAssets'), value: stats?.assets?.critical || 0, icon: Package },
    { label: 'PAT Overdue', value: stats?.pat_tests?.overdue || 0, icon: Lightning, danger: stats?.pat_tests?.overdue > 0 },
    { label: t('employees'), value: stats?.employees?.total || 0, icon: Users },
    { label: t('assets'), value: stats?.assets?.total || 0, icon: Package }
  ];

  return (
    <div className="space-y-6" data-testid="dashboard">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className={`stat-card ${k.danger ? 'danger' : k.warning ? 'warning' : ''}`} data-testid={`kpi-card-${k.label.replace(/\s+/g, '-').toLowerCase()}`}>
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wider text-zinc-400 mb-2">{k.label}</p>
                  <p className={`text-2xl font-mono font-bold ${k.danger ? 'text-red-400' : ''}`}>{k.value}</p>
                </div>
                <Icon size={28} className={k.danger ? 'text-red-600' : k.warning ? 'text-yellow-600' : 'text-zinc-600'} weight="duotone" />
              </div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card p-6" data-testid="chart-wo-trend">
          <h2 className="text-base font-semibold mb-4 tracking-tight">{t('workOrders')} Trend (30 days)</h2>
          <ResponsiveContainer width="100%" height={220}>
            <LineChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis dataKey="date" stroke="#71717a" style={{ fontSize: 10 }} tickFormatter={(d) => d.slice(5)} />
              <YAxis stroke="#71717a" style={{ fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #27272a' }} />
              <Line type="monotone" dataKey="count" stroke="#facc15" strokeWidth={2} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>

        <div className="card p-6" data-testid="chart-wo-by-status">
          <h2 className="text-base font-semibold mb-4 tracking-tight">By Status</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={byStatus}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis dataKey="name" stroke="#71717a" style={{ fontSize: 10 }} />
              <YAxis stroke="#71717a" style={{ fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #27272a' }} />
              <Bar dataKey="value" fill="#facc15" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="card p-6" data-testid="chart-wo-by-type">
          <h2 className="text-base font-semibold mb-4 tracking-tight">By Maintenance Type</h2>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={byType} cx="50%" cy="50%" outerRadius={70} dataKey="value" label={(e) => `${e.name}: ${e.value}`}>
                {byType.map((entry, i) => <Cell key={`pie-${entry.name}`} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #27272a' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </div>

        <div className="card p-6" data-testid="chart-assets-by-crit">
          <h2 className="text-base font-semibold mb-4 tracking-tight">Assets by Criticality</h2>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={byCrit}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis dataKey="name" stroke="#71717a" style={{ fontSize: 10 }} />
              <YAxis stroke="#71717a" style={{ fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #27272a' }} />
              <Bar dataKey="value">
                {byCrit.map((d) => (
                  <Cell key={`crit-${d.name}`} fill={d.name === 'Critical' ? '#ef4444' : d.name === 'High' ? '#facc15' : '#71717a'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="card p-6" data-testid="recent-activity">
        <h2 className="text-lg font-semibold mb-4 tracking-tight">{t('recentActivity')}</h2>
        {recent.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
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
                {recent.slice(0, 10).map((w) => (
                  <tr key={w.work_order_no} className="table-row">
                    <td className="py-2 px-3 font-mono">{w.work_order_no}</td>
                    <td className="py-2 px-3">{w.work_title}</td>
                    <td className="py-2 px-3"><span className="text-xs px-2 py-1 bg-zinc-800 text-zinc-300">{w.maintenance_type}</span></td>
                    <td className="py-2 px-3"><span className={`text-xs px-2 py-1 ${w.priority === 'Critical' ? 'bg-red-500/20 text-red-400' : w.priority === 'High' ? 'bg-yellow-500/20 text-yellow-400' : 'bg-zinc-800 text-zinc-300'}`}>{w.priority}</span></td>
                    <td className="py-2 px-3"><span className={`text-xs px-2 py-1 ${w.wo_status === 'Completed' ? 'bg-green-500/20 text-green-400' : w.wo_status === 'In Progress' ? 'bg-blue-500/20 text-blue-400' : 'bg-zinc-800 text-zinc-300'}`}>{w.wo_status}</span></td>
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

import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, Cell } from 'recharts';

function Reliability() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [metrics, setMetrics] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/reliability'); setMetrics(data); }
    catch (e) { console.error(e); } finally { setLoading(false); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  const chartData = metrics.map(m => ({
    name: m.asset_id,
    availability: m.availability,
    mtbf: m.mtbf_hours,
    mttr: m.mttr_hours
  }));

  const avgAvail = metrics.length ? (metrics.reduce((s, m) => s + m.availability, 0) / metrics.length).toFixed(2) : 0;
  const totalFailures = metrics.reduce((s, m) => s + m.failures, 0);

  return (
    <div className="space-y-6" data-testid="reliability-page">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('reliability')}</h1>
        <p className="text-sm text-zinc-400 mt-1">MTBF / MTTR / Availability Analysis</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-6">
          <p className="text-xs uppercase tracking-wider text-zinc-400 mb-2">Average Availability</p>
          <p className="text-3xl font-mono font-bold text-green-400">{avgAvail}%</p>
        </div>
        <div className="card p-6">
          <p className="text-xs uppercase tracking-wider text-zinc-400 mb-2">Total Failures</p>
          <p className="text-3xl font-mono font-bold">{totalFailures}</p>
        </div>
        <div className="card p-6">
          <p className="text-xs uppercase tracking-wider text-zinc-400 mb-2">Assets Tracked</p>
          <p className="text-3xl font-mono font-bold">{metrics.length}</p>
        </div>
      </div>

      <div className="card p-6">
        <h2 className="text-lg font-semibold mb-4">Availability by Asset (%)</h2>
        {chartData.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272a" />
              <XAxis dataKey="name" stroke="#71717a" style={{ fontSize: '12px' }} />
              <YAxis stroke="#71717a" style={{ fontSize: '12px' }} />
              <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #27272a' }} />
              <Bar dataKey="availability" name="Availability %">
                {chartData.map((d, i) => (
                  <Cell key={i} fill={d.availability >= 95 ? '#10b981' : d.availability >= 80 ? '#facc15' : '#ef4444'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="card p-6">
        <h2 className="text-lg font-semibold mb-4">Reliability Metrics Table</h2>
        {metrics.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('assetId')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('description')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('criticality')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('failures')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('mtbf')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('mttr')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('availability')}</th>
                </tr>
              </thead>
              <tbody>
                {metrics.map((m) => (
                  <tr key={m.asset_id} className="table-row">
                    <td className="py-2 px-3 font-mono">{m.asset_id}</td>
                    <td className="py-2 px-3">{m.asset_description}</td>
                    <td className="py-2 px-3"><span className={`text-xs px-2 py-1 ${m.criticality === 'Critical' ? 'bg-red-500/20 text-red-400' : 'bg-zinc-800 text-zinc-300'}`}>{m.criticality}</span></td>
                    <td className="py-2 px-3 text-right font-mono">{m.failures}</td>
                    <td className="py-2 px-3 text-right font-mono">{m.mtbf_hours.toLocaleString()}</td>
                    <td className="py-2 px-3 text-right font-mono">{m.mttr_hours}</td>
                    <td className="py-2 px-3 text-right font-mono">
                      <span className={m.availability >= 95 ? 'text-green-400' : m.availability >= 80 ? 'text-yellow-400' : 'text-red-400'}>{m.availability}%</span>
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

export default Reliability;

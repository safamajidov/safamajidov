import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Warning, Clock, ArrowRight, Funnel } from '@phosphor-icons/react';

const TYPE_LABEL = {
  pat_test: 'PAT Test',
  training: 'Training',
  tool_calibration: 'Tool Calibration',
  calibration: 'Calibration'
};

const STATUS_COLOR = {
  OVERDUE: 'bg-red-500/20 text-red-400 border-red-500',
  EXPIRED: 'bg-red-500/20 text-red-400 border-red-500',
  'DUE SOON': 'bg-yellow-500/20 text-yellow-400 border-yellow-500',
  EXPIRING: 'bg-yellow-500/20 text-yellow-400 border-yellow-500',
  UPCOMING: 'bg-blue-500/20 text-blue-400 border-blue-500'
};

export default function ExpiringSoon() {
  const { api } = useAuth();
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);
  const [typeFilter, setTypeFilter] = useState('');
  const [loading, setLoading] = useState(true);

  const load = async (d) => {
    setLoading(true);
    try {
      const { data } = await api.get(`/api/expiry/upcoming?days=${d || days}`);
      setData(data);
    } catch (e) { console.warn('expiry load failed', e); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(days); }, [days]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading && !data) return <div className="text-zinc-400">Loading…</div>;
  if (!data) return null;

  const items = data.items.filter((i) => !typeFilter || i.type === typeFilter);
  const c = data.counts;

  return (
    <div className="space-y-6" data-testid="expiring-page">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Due / Expiring</h1>
          <p className="text-sm text-zinc-400 mt-1">PAT, Training, Tool Calibration — bir yerdə</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <label className="text-xs uppercase tracking-wider text-zinc-400">Horizon:</label>
          <select value={days} onChange={(e) => setDays(parseInt(e.target.value))} className="input-field" data-testid="expiry-horizon-select">
            <option value={7}>7 days</option>
            <option value={14}>14 days</option>
            <option value={30}>30 days</option>
            <option value={60}>60 days</option>
            <option value={90}>90 days</option>
            <option value={365}>365 days</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="card p-4 border-l-2 border-red-500" data-testid="expiry-count-overdue">
          <p className="text-xs uppercase tracking-wider text-zinc-400">Overdue</p>
          <p className="text-3xl font-bold text-red-400 mt-1">{c.overdue}</p>
        </div>
        <div className="card p-4 border-l-2 border-yellow-500" data-testid="expiry-count-due-soon">
          <p className="text-xs uppercase tracking-wider text-zinc-400">Due ≤ 7d</p>
          <p className="text-3xl font-bold text-yellow-400 mt-1">{c.due_soon}</p>
        </div>
        <div className="card p-4" data-testid="expiry-count-expiring">
          <p className="text-xs uppercase tracking-wider text-zinc-400">Expiring 8-30d</p>
          <p className="text-3xl font-bold text-zinc-200 mt-1">{c.expiring}</p>
        </div>
        <div className="card p-4" data-testid="expiry-count-upcoming">
          <p className="text-xs uppercase tracking-wider text-zinc-400">Upcoming &gt;30d</p>
          <p className="text-3xl font-bold text-zinc-200 mt-1">{c.upcoming}</p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <Funnel size={16} className="text-zinc-400" />
        <button onClick={() => setTypeFilter('')} className={`px-3 py-1.5 text-xs ${!typeFilter ? 'bg-yellow-400 text-black font-semibold' : 'bg-zinc-800 text-zinc-300'}`} data-testid="expiry-filter-all">All ({data.items.length})</button>
        {Object.entries(TYPE_LABEL).map(([k, label]) => {
          const cnt = data.items.filter(i => i.type === k).length;
          return (
            <button key={k} onClick={() => setTypeFilter(k)} className={`px-3 py-1.5 text-xs ${typeFilter === k ? 'bg-yellow-400 text-black font-semibold' : 'bg-zinc-800 text-zinc-300'}`} data-testid={`expiry-filter-${k}`}>
              {label} ({cnt})
            </button>
          );
        })}
      </div>

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-500">
              <th className="text-left py-3 px-3">Type</th>
              <th className="text-left py-3 px-3">Item</th>
              <th className="text-left py-3 px-3">Due Date</th>
              <th className="text-left py-3 px-3">Days</th>
              <th className="text-left py-3 px-3">Status</th>
              <th className="text-left py-3 px-3">Owner</th>
              <th className="text-left py-3 px-3">Location</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 ? (
              <tr><td colSpan="7" className="py-8 text-center text-zinc-500 text-xs">No items in this horizon</td></tr>
            ) : items.map((i, idx) => (
              <tr key={`${i.type}-${i.id}-${idx}`} className="border-b border-zinc-800 hover:bg-zinc-900" data-testid={`expiry-row-${idx}`}>
                <td className="py-2 px-3 text-xs uppercase tracking-wider text-zinc-400">{TYPE_LABEL[i.type] || i.type}</td>
                <td className="py-2 px-3 font-medium">{i.title}</td>
                <td className="py-2 px-3 font-mono text-xs">{(i.due_date || '').slice(0, 10)}</td>
                <td className="py-2 px-3 font-mono text-xs">
                  {i.days_left < 0 ? (
                    <span className="text-red-400 flex items-center gap-1"><Warning size={12} weight="fill" /> {Math.abs(i.days_left)}d ago</span>
                  ) : i.days_left === 0 ? <span className="text-yellow-400">Today</span> : (
                    <span className="text-zinc-300 flex items-center gap-1"><Clock size={12} /> {i.days_left}d</span>
                  )}
                </td>
                <td className="py-2 px-3"><span className={`px-2 py-0.5 text-[10px] uppercase tracking-wider border ${STATUS_COLOR[i.status] || 'bg-zinc-800'}`}>{i.status}</span></td>
                <td className="py-2 px-3 text-xs text-zinc-400">{i.owner || '-'}</td>
                <td className="py-2 px-3 text-xs text-zinc-400">{i.location || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

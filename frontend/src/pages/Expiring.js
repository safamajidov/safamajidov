/**
 * Due / Expiring page — consolidated view of PAT, Training, Tool calibration expiries.
 * Sortable by due date / days_left, filterable by type and status.
 */
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Lightning, GraduationCap, Toolbox, Funnel, Warning, CheckCircle, Clock } from '@phosphor-icons/react';
import { toast } from 'sonner';

const TYPE_META = {
  pat_test: { label: 'PAT Test', Icon: Lightning, route: '/pat-tests' },
  training: { label: 'Training', Icon: GraduationCap, route: '/training' },
  tool_calibration: { label: 'Tool Calibration', Icon: Toolbox, route: '/tools' },
};

const STATUS_COLOR = {
  Expired: 'bg-red-500/10 text-red-400 border-red-500',
  'Expiring Soon': 'bg-yellow-500/10 text-yellow-400 border-yellow-500',
  Valid: 'bg-green-500/10 text-green-400 border-green-500',
};

const SEVERITY_COLOR = {
  critical: 'text-red-400',
  warning: 'text-yellow-400',
  notice: 'text-blue-400',
  ok: 'text-zinc-400',
};

export default function Expiring() {
  const { api } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState({ items: [], counts: {}, by_module: {}, lead_time: {} });
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState(90);
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState('days_left');
  const [sortDir, setSortDir] = useState('asc');

  // Lead time editor
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadForm, setLeadForm] = useState({ lead_warning: 30, lead_notice: 14, lead_critical: 7 });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: d } = await api.get(`/api/expiry/upcoming?days=${days}`);
      setData(d);
      if (d.lead_time) setLeadForm(d.lead_time);
    } catch { toast.error('Failed to load expiries'); }
    finally { setLoading(false); }
  }, [api, days]);

  useEffect(() => { load(); }, [load]);

  const items = useMemo(() => {
    let list = [...(data.items || [])];
    if (typeFilter) list = list.filter((i) => i.type === typeFilter);
    if (statusFilter) list = list.filter((i) => i.expiry_status === statusFilter);
    list.sort((a, b) => {
      const va = a[sortBy]; const vb = b[sortBy];
      if (va === vb) return 0;
      const cmp = va > vb ? 1 : -1;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return list;
  }, [data.items, typeFilter, statusFilter, sortBy, sortDir]);

  const onSort = (key) => {
    if (sortBy === key) setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    else { setSortBy(key); setSortDir('asc'); }
  };

  const saveLead = async () => {
    try {
      await api.put('/api/expiry/lead-time', leadForm);
      toast.success('Lead time updated');
      setLeadOpen(false);
      load();
    } catch (e) { toast.error(e.response?.data?.detail || 'Failed (Admin only)'); }
  };

  return (
    <div className="space-y-6" data-testid="expiring-page">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Due & Expiring</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">PAT · Training · Tool Calibration · horizon {days}d</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="input-field text-xs" data-testid="horizon-select">
            <option value={30}>Next 30 days</option>
            <option value={60}>Next 60 days</option>
            <option value={90}>Next 90 days</option>
            <option value={180}>Next 180 days</option>
            <option value={365}>Next 365 days</option>
          </select>
          <button onClick={() => setLeadOpen(!leadOpen)} className="btn-secondary flex items-center gap-2" data-testid="lead-time-btn">
            <Funnel size={14} /> Lead Times
          </button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <SummaryCard label="Expired" value={data.counts?.expired || 0} icon={Warning} cls="border-red-500/40 text-red-400" testid="card-expired" />
        <SummaryCard label="Expiring Soon" value={data.counts?.expiring_soon || 0} icon={Clock} cls="border-yellow-500/40 text-yellow-400" testid="card-expiring-soon" />
        <SummaryCard label="Critical (≤ critical lead)" value={data.counts?.critical || 0} icon={Warning} cls="border-red-500/40 text-red-300" testid="card-critical" />
        <SummaryCard label="PAT Tests" value={data.by_module?.pat_test || 0} icon={Lightning} cls="border-zinc-700 text-zinc-200" testid="card-pat-count" />
        <SummaryCard label="Tools" value={data.by_module?.tool_calibration || 0} icon={Toolbox} cls="border-zinc-700 text-zinc-200" testid="card-tool-count" />
      </div>

      {/* Lead time editor */}
      {leadOpen && (
        <div className="card p-4" data-testid="lead-time-editor">
          <p className="text-xs uppercase tracking-wider text-zinc-500 mb-3">Configurable Lead Times (days before due)</p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {[
              { key: 'lead_warning', label: 'Notice (warning at)', help: 'Items within this many days are flagged as Expiring Soon.' },
              { key: 'lead_notice', label: 'Mid (notice at)', help: 'Within this many days = warning severity.' },
              { key: 'lead_critical', label: 'Critical (alert at)', help: 'Within this many days = critical severity (red).' },
            ].map((f) => (
              <div key={f.key}>
                <label className="text-xs uppercase tracking-wider text-zinc-400 mb-1 block">{f.label}</label>
                <input type="number" min={1} max={365} value={leadForm[f.key]} onChange={(e) => setLeadForm({ ...leadForm, [f.key]: Number(e.target.value) })} className="input-field w-full" data-testid={`lead-input-${f.key}`} />
                <p className="text-[10px] text-zinc-500 mt-1">{f.help}</p>
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button onClick={() => setLeadOpen(false)} className="btn-secondary">Cancel</button>
            <button onClick={saveLead} className="btn-primary" data-testid="lead-save-btn">Save (Admin)</button>
          </div>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="input-field text-xs" data-testid="filter-type">
          <option value="">All modules</option>
          <option value="pat_test">PAT Test</option>
          <option value="training">Training</option>
          <option value="tool_calibration">Tool Calibration</option>
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="input-field text-xs" data-testid="filter-status">
          <option value="">All statuses</option>
          <option value="Expired">Expired</option>
          <option value="Expiring Soon">Expiring Soon</option>
          <option value="Valid">Valid</option>
        </select>
        <p className="text-xs text-zinc-500 font-mono ml-2">{items.length} items</p>
      </div>

      {/* Table */}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead>
            <tr className="border-b border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-500">
              <th className="text-left py-3 px-3 w-12">#</th>
              <SortHead label="Module" k="type" sortBy={sortBy} sortDir={sortDir} onSort={onSort} />
              <SortHead label="Item" k="title" sortBy={sortBy} sortDir={sortDir} onSort={onSort} />
              <SortHead label="Due Date" k="due_date" sortBy={sortBy} sortDir={sortDir} onSort={onSort} />
              <SortHead label="Days Left" k="days_left" sortBy={sortBy} sortDir={sortDir} onSort={onSort} />
              <SortHead label="Status" k="expiry_status" sortBy={sortBy} sortDir={sortDir} onSort={onSort} />
              <th className="text-left py-3 px-3">Owner</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} className="py-12 text-center text-zinc-500 text-xs">Loading…</td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={8} className="py-12 text-center text-zinc-500 text-xs"><CheckCircle size={28} className="text-green-400 mx-auto mb-2" /> All caught up.</td></tr>
            ) : items.map((it, idx) => {
              const meta = TYPE_META[it.type] || {};
              const Icon = meta.Icon;
              return (
                <tr key={`${it.type}-${it.id}-${idx}`} className="border-b border-zinc-800 hover:bg-zinc-900" data-testid={`expiry-row-${it.type}-${it.id}`}>
                  <td className="py-2 px-3 text-xs text-zinc-500 font-mono">{idx + 1}</td>
                  <td className="py-2 px-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-zinc-300">
                      {Icon ? <Icon size={14} className={SEVERITY_COLOR[it.severity] || ''} /> : null}
                      {meta.label || it.type}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-xs text-zinc-200 max-w-[260px] truncate" title={it.title}>{it.title}</td>
                  <td className="py-2 px-3 text-xs font-mono">{String(it.due_date || '').slice(0, 10)}</td>
                  <td className={`py-2 px-3 text-xs font-mono ${it.days_left < 0 ? 'text-red-400' : it.severity === 'critical' ? 'text-red-300' : it.severity === 'warning' ? 'text-yellow-400' : 'text-zinc-300'}`}>
                    {it.days_left < 0 ? `${Math.abs(it.days_left)}d ago` : `${it.days_left}d`}
                  </td>
                  <td className="py-2 px-3 text-xs">
                    <span className={`px-2 py-0.5 text-[10px] uppercase tracking-wider border ${STATUS_COLOR[it.expiry_status] || ''}`}>{it.expiry_status}</span>
                  </td>
                  <td className="py-2 px-3 text-xs text-zinc-400">{it.owner || '-'}</td>
                  <td className="py-2 px-3 text-right">
                    <button onClick={() => navigate(meta.route || '/')} className="text-xs text-yellow-400 hover:underline" data-testid={`expiry-open-${it.type}-${it.id}`}>Open</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SummaryCard({ label, value, icon: Icon, cls, testid }) {
  return (
    <div className={`card p-4 border-l-2 ${cls || ''}`} data-testid={testid}>
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
        <Icon size={16} className="opacity-70" />
      </div>
      <p className="text-2xl font-bold mt-2 font-mono">{value}</p>
    </div>
  );
}

function SortHead({ label, k, sortBy, sortDir, onSort }) {
  const active = sortBy === k;
  return (
    <th onClick={() => onSort(k)} className="text-left py-3 px-3 cursor-pointer select-none hover:text-yellow-400" data-testid={`sort-${k}`}>
      {label}{active && (sortDir === 'asc' ? ' ▲' : ' ▼')}
    </th>
  );
}

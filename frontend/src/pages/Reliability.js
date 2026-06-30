/**
 * Reliability is read-only — metrics are computed from Work Orders + Assets.
 * MTBF = total_operation_hours / failures
 * MTTR = total_downtime_hours / failures
 * Availability (%) = total_operation_hours / (total_operation_hours + total_downtime_hours) * 100
 */
import React, { useState, useEffect, useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Funnel, DownloadSimple, MagnifyingGlass } from '@phosphor-icons/react';
import { toast } from 'sonner';
import Pagination from '../components/Pagination';
import { useDebounce } from '../hooks/useDebounce';

const COLUMNS = [
  { key: 'asset_id', label: 'Parent Asset ID', filter: 'text', isId: true },
  { key: 'asset_sub_type_id', label: 'Asset Sub Type ID', filter: 'text' },
  { key: 'asset_description', label: 'Asset Description', filter: 'text' },
  { key: 'failures', label: 'Failures', filter: 'text' },
  { key: 'total_operation_hours', label: 'Total Operation Hours', filter: 'text' },
  { key: 'total_downtime_hours', label: 'Total Downtime Hours', filter: 'text' },
  { key: 'mtbf', label: 'MTBF', filter: 'text' },
  { key: 'mttr', label: 'MTTR', filter: 'text' },
  { key: 'availability', label: 'Availability (%)', filter: 'text' },
  { key: 'reliability_percent', label: 'Reliability (%)', filter: 'text' },
  { key: 'comments', label: 'Comments', filter: 'text' },
];

function matchesFilter(value, filter) {
  if (!filter) return true;
  if (value === null || value === undefined) return false;
  return String(value).toLowerCase().includes(filter.toLowerCase());
}

export default function Reliability() {
  const { api } = useAuth();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 300);
  const [colFilters, setColFilters] = useState({});
  const [showFilters, setShowFilters] = useState(false);
  const [skip, setSkip] = useState(0);
  const limit = 25;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const [{ data: metrics }, { data: wos }] = await Promise.all([
          api.get('/api/reliability'),
          api.get('/api/work-orders?paged=1&limit=5000'),
        ]);
        const woList = Array.isArray(wos) ? wos : (wos.items || []);
        const items = (metrics || []).map((m) => {
          let totalOp = 0, totalDown = 0;
          for (const w of woList) {
            const aid = w.parent_asset_id || (Array.isArray(w.asset_ids) ? w.asset_ids[0] : null);
            if (aid === m.asset_id) {
              totalOp += Number(w.operation_hours) || 0;
              totalDown += Number(w.downtime_hours) || 0;
            }
          }
          const failures = m.failures || 0;
          const mtbf = failures > 0 ? (totalOp / failures) : (m.mtbf_hours || 0);
          const mttr = failures > 0 ? (totalDown / failures) : (m.mttr_hours || 0);
          const total = totalOp + totalDown;
          const availability = total > 0 ? (totalOp / total) * 100 : (m.availability || 100);
          const reliability_percent = Math.max(0, Math.min(100, availability));
          return {
            asset_id: m.asset_id,
            asset_sub_type_id: m.asset_sub_type_id || '',
            asset_description: m.asset_description || '',
            failures,
            total_operation_hours: Number(totalOp.toFixed(2)),
            total_downtime_hours: Number(totalDown.toFixed(2)),
            mtbf: Number(mtbf.toFixed(2)),
            mttr: Number(mttr.toFixed(2)),
            availability: Number(availability.toFixed(2)),
            reliability_percent: Number(reliability_percent.toFixed(2)),
            comments: '',
          };
        });
        if (!cancelled) setRows(items);
      } catch (e) { if (!cancelled) toast.error('Failed to load reliability data'); }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [api]);

  const filtered = useMemo(() => rows.filter((r) => {
    if (debouncedSearch) {
      const s = debouncedSearch.toLowerCase();
      const hit = COLUMNS.some((c) => String(r[c.key] ?? '').toLowerCase().includes(s));
      if (!hit) return false;
    }
    for (const c of COLUMNS) {
      if (colFilters[c.key] && !matchesFilter(r[c.key], colFilters[c.key])) return false;
    }
    return true;
  }), [rows, debouncedSearch, colFilters]);

  const pageRows = filtered.slice(skip, skip + limit);

  const exportCsv = () => {
    try {
      const headers = COLUMNS.map((c) => c.label);
      const csvLines = [headers.join(',')];
      for (const r of filtered) csvLines.push(COLUMNS.map((c) => `"${String(r[c.key] ?? '').replace(/"/g, '""')}"`).join(','));
      const blob = new Blob([csvLines.join('\n')], { type: 'text/csv' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'reliability_metrics.csv';
      document.body.appendChild(a); a.click(); a.remove();
    } catch { toast.error('Export failed'); }
  };

  return (
    <div className="space-y-6" data-testid="reliability-page">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Reliability</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{filtered.length} records · auto-calculated from Work Orders</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowFilters(!showFilters)} className={`btn-secondary flex items-center gap-2 ${showFilters ? 'bg-yellow-400/10 text-yellow-400' : ''}`} data-testid="toggle-filters-btn"><Funnel size={16} /> Filters</button>
          <button onClick={exportCsv} className="btn-secondary flex items-center gap-2" data-testid="export-btn"><DownloadSimple size={16} /> Export CSV</button>
        </div>
      </div>

      <div className="relative max-w-md">
        <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} className="input-field w-full pl-9" data-testid="global-search-input" />
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[1200px]">
          <thead>
            <tr className="border-b border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-500">
              <th className="text-left py-3 px-3 w-12">#</th>
              {COLUMNS.map((c) => <th key={c.key} className="text-left py-3 px-3 whitespace-nowrap">{c.label}</th>)}
            </tr>
            {showFilters && (
              <tr className="border-b border-zinc-800 bg-zinc-950">
                <th></th>
                {COLUMNS.map((c) => (
                  <th key={c.key} className="py-2 px-2">
                    <input type="text" value={colFilters[c.key] || ''} onChange={(e) => setColFilters({ ...colFilters, [c.key]: e.target.value })} placeholder="filter" className="input-field w-full text-xs" data-testid={`col-filter-${c.key}`} />
                  </th>
                ))}
              </tr>
            )}
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={COLUMNS.length + 1} className="py-12 text-center text-zinc-500 text-xs">Loading…</td></tr>
            ) : pageRows.length === 0 ? (
              <tr><td colSpan={COLUMNS.length + 1} className="py-12 text-center text-zinc-500 text-xs">No reliability data. Add Assets and Work Orders first.</td></tr>
            ) : pageRows.map((r, idx) => (
              <tr key={r.asset_id || idx} className="border-b border-zinc-800 hover:bg-zinc-900" data-testid={`row-${r.asset_id}`}>
                <td className="py-2 px-3 font-mono text-xs text-zinc-500">{skip + idx + 1}</td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="py-2 px-3 text-xs whitespace-nowrap">
                    {c.isId ? <span className="font-mono text-yellow-400">{r[c.key]}</span> : <span className="text-zinc-300 font-mono">{r[c.key] !== undefined && r[c.key] !== null ? String(r[c.key]) : '-'}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination skip={skip} limit={limit} total={filtered.length} onChange={({ skip: s }) => setSkip(s)} />
      </div>
    </div>
  );
}

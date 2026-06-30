/**
 * Management Dashboard — KPI cards + charts + lists driven by /api/dashboard/management-kpis,
 * /api/dashboard/overdue-work-orders, /api/dashboard/low-stock-parts, /api/dashboard/reliability-kpis,
 * /api/expiry/upcoming.
 */
import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import {
  BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend
} from 'recharts';
import {
  ClipboardText, Warning, CheckCircle, Clock, Package, ChartLineUp,
  CurrencyDollar, Lightning, GraduationCap, Toolbox, Wrench, Funnel
} from '@phosphor-icons/react';
import { toast } from 'sonner';

const COLORS = ['#facc15', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#f97316', '#06b6d4', '#84cc16', '#ef4444'];
const PRIORITY_COLOR = { Critical: '#ef4444', High: '#facc15', Medium: '#3b82f6', Low: '#22c55e' };
const STATUS_COLOR = { Open: '#3b82f6', 'In Progress': '#facc15', Completed: '#22c55e', Closed: '#22c55e', Cancelled: '#ef4444', 'On Hold': '#71717a', 'Waiting Parts': '#a855f7' };
const TYPE_COLOR = { Preventive: '#22c55e', Predictive: '#06b6d4', Corrective: '#ef4444', Inspection: '#3b82f6', Calibration: '#facc15', Project: '#a855f7' };
const CRIT_COLOR = { Critical: '#ef4444', High: '#facc15', Medium: '#3b82f6', Low: '#22c55e' };

export default function Dashboard() {
  const { api } = useAuth();
  const navigate = useNavigate();

  const [filters, setFilters] = useState({ project_wbs: '', start_date: '', end_date: '', discipline: '', area: '' });
  const [filterOptions, setFilterOptions] = useState({ projects: [], disciplines: [], areas: [] });
  const [kpi, setKpi] = useState(null);
  const [overdue, setOverdue] = useState([]);
  const [lowStock, setLowStock] = useState([]);
  const [reliability, setReliability] = useState([]);
  const [expiring, setExpiring] = useState({ items: [], counts: {}, by_module: {} });
  const [loading, setLoading] = useState(true);

  const buildQs = useCallback(() => {
    const p = new URLSearchParams();
    if (filters.project_wbs) p.set('project_wbs', filters.project_wbs);
    if (filters.start_date) p.set('start_date', filters.start_date);
    if (filters.end_date) p.set('end_date', filters.end_date);
    if (filters.discipline) p.set('discipline', filters.discipline);
    if (filters.area) p.set('area', filters.area);
    return p.toString();
  }, [filters]);

  useEffect(() => {
    (async () => {
      try { const { data } = await api.get('/api/dashboard/filter-options'); setFilterOptions(data || {}); } catch {/*ignore*/}
    })();
  }, [api]);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = buildQs();
    try {
      const [k, o, ls, rel, exp] = await Promise.all([
        api.get(`/api/dashboard/management-kpis${qs ? '?' + qs : ''}`),
        api.get('/api/dashboard/overdue-work-orders'),
        api.get('/api/dashboard/low-stock-parts?limit=10'),
        api.get('/api/dashboard/reliability-kpis?top=10'),
        api.get('/api/expiry/upcoming?days=60'),
      ]);
      setKpi(k.data);
      setOverdue(o.data || []);
      setLowStock(ls.data || []);
      setReliability(rel.data || []);
      setExpiring(exp.data || { items: [], counts: {}, by_module: {} });
    } catch (e) { toast.error('Failed to load dashboard'); }
    finally { setLoading(false); }
  }, [api, buildQs]);

  useEffect(() => { load(); }, [load]);

  const clearFilters = () => setFilters({ project_wbs: '', start_date: '', end_date: '', discipline: '', area: '' });
  const k = kpi?.kpis || {};
  const upcomingExpiring = useMemo(() => (expiring.items || []).filter((i) => i.expiry_status !== 'Valid').slice(0, 8), [expiring]);

  return (
    <div className="space-y-6" data-testid="dashboard-page">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Management Dashboard</h1>
        <p className="text-sm text-zinc-400 mt-1 font-mono">Live KPIs from Work Orders, Assets, Parts, PAT, Training, Tools</p>
      </div>

      <div className="card p-4" data-testid="dashboard-filters">
        <div className="flex items-center gap-2 mb-3">
          <Funnel size={14} className="text-yellow-400" />
          <p className="text-xs uppercase tracking-wider text-zinc-400">Filters</p>
          <button onClick={clearFilters} className="ml-auto text-[10px] text-zinc-500 hover:text-yellow-400" data-testid="clear-filters-btn">Clear</button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <FilterField label="Project (WBS)" testid="filter-project">
            <select value={filters.project_wbs} onChange={(e) => setFilters({ ...filters, project_wbs: e.target.value })} className="input-field w-full text-xs" data-testid="filter-project-input">
              <option value="">All projects</option>
              {(filterOptions.projects || []).map((p) => <option key={p.project_wbs} value={p.project_wbs}>{p.project_wbs} — {p.project_name}</option>)}
            </select>
          </FilterField>
          <FilterField label="From Date" testid="filter-start">
            <input type="date" value={filters.start_date} onChange={(e) => setFilters({ ...filters, start_date: e.target.value })} className="input-field w-full text-xs" data-testid="filter-start-input" />
          </FilterField>
          <FilterField label="To Date" testid="filter-end">
            <input type="date" value={filters.end_date} onChange={(e) => setFilters({ ...filters, end_date: e.target.value })} className="input-field w-full text-xs" data-testid="filter-end-input" />
          </FilterField>
          <FilterField label="Discipline" testid="filter-discipline">
            <select value={filters.discipline} onChange={(e) => setFilters({ ...filters, discipline: e.target.value })} className="input-field w-full text-xs" data-testid="filter-discipline-input">
              <option value="">All</option>
              {(filterOptions.disciplines || []).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </FilterField>
          <FilterField label="Area/Location" testid="filter-area">
            <select value={filters.area} onChange={(e) => setFilters({ ...filters, area: e.target.value })} className="input-field w-full text-xs" data-testid="filter-area-input">
              <option value="">All</option>
              {(filterOptions.areas || []).map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </FilterField>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <KpiCard label="Total WO" value={k.total_wo || 0} icon={ClipboardText} cls="border-yellow-400/40 text-yellow-400" testid="kpi-total-wo" />
        <KpiCard label="Open" value={k.open_wo || 0} icon={Clock} cls="border-blue-500/40 text-blue-400" testid="kpi-open-wo" />
        <KpiCard label="In Progress" value={k.in_progress_wo || 0} icon={ChartLineUp} cls="border-yellow-500/40 text-yellow-400" testid="kpi-in-progress-wo" />
        <KpiCard label="Closed" value={k.closed_wo || 0} icon={CheckCircle} cls="border-green-500/40 text-green-400" testid="kpi-closed-wo" />
        <KpiCard label="Overdue" value={k.overdue_wo || 0} icon={Warning} cls="border-red-500/40 text-red-400" testid="kpi-overdue-wo" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="By Maintenance Type" testid="chart-by-type">
          <ResponsiveContainer width="100%" height={240}>
            <PieChart>
              <Pie data={kpi?.by_type || []} dataKey="value" nameKey="name" outerRadius={80}>
                {(kpi?.by_type || []).map((e, i) => <Cell key={i} fill={TYPE_COLOR[e.name] || COLORS[i % COLORS.length]} />)}
              </Pie>
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <Tooltip contentStyle={{ backgroundColor: '#0a0a0a', border: '1px solid #27272a', fontSize: 12 }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="By Priority" testid="chart-by-priority">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={kpi?.by_priority || []}>
              <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
              <XAxis dataKey="name" stroke="#71717a" fontSize={11} />
              <YAxis stroke="#71717a" fontSize={11} />
              <Tooltip contentStyle={{ backgroundColor: '#0a0a0a', border: '1px solid #27272a', fontSize: 12 }} cursor={{ fill: '#18181b' }} />
              <Bar dataKey="value">
                {(kpi?.by_priority || []).map((e, i) => <Cell key={i} fill={PRIORITY_COLOR[e.name] || COLORS[i % COLORS.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="By Status" testid="chart-by-status">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={kpi?.by_status || []}>
              <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
              <XAxis dataKey="name" stroke="#71717a" fontSize={11} />
              <YAxis stroke="#71717a" fontSize={11} />
              <Tooltip contentStyle={{ backgroundColor: '#0a0a0a', border: '1px solid #27272a', fontSize: 12 }} cursor={{ fill: '#18181b' }} />
              <Bar dataKey="value">
                {(kpi?.by_status || []).map((e, i) => <Cell key={i} fill={STATUS_COLOR[e.name] || COLORS[i % COLORS.length]} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="By Discipline" testid="chart-by-discipline">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={kpi?.by_discipline || []}>
              <CartesianGrid stroke="#27272a" strokeDasharray="3 3" />
              <XAxis dataKey="name" stroke="#71717a" fontSize={11} />
              <YAxis stroke="#71717a" fontSize={11} />
              <Tooltip contentStyle={{ backgroundColor: '#0a0a0a', border: '1px solid #27272a', fontSize: 12 }} cursor={{ fill: '#18181b' }} />
              <Bar dataKey="value" fill="#facc15" />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KpiCard label="On-Time Rate" value={`${k.on_time_rate || 0}%`} icon={CheckCircle} cls="border-green-500/40 text-green-400" testid="kpi-on-time" />
        <KpiCard label="Backlog" value={`${k.backlog_count || 0} WOs · ${k.backlog_hours || 0}h`} icon={Clock} cls="border-yellow-500/40 text-yellow-400" testid="kpi-backlog" />
        <KpiCard label="Maint. Cost" value={`$${(k.total_wo_cost || 0).toLocaleString()}`} icon={CurrencyDollar} cls="border-zinc-700 text-zinc-200" testid="kpi-wo-cost" />
        <KpiCard label="PO Value" value={`$${(k.total_po_cost || 0).toLocaleString()}`} icon={CurrencyDollar} cls="border-zinc-700 text-zinc-200" testid="kpi-po-cost" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ListCard title="Overdue Work Orders" testid="list-overdue-wo" onMore={() => navigate('/work-orders')} loading={loading} empty="No overdue work orders.">
          {overdue.slice(0, 8).map((w, i) => (
            <button key={w.work_order_no || i} onClick={() => navigate('/work-orders')} className="w-full text-left flex items-center justify-between gap-3 px-3 py-2 hover:bg-zinc-900 border-b border-zinc-900" data-testid={`overdue-row-${i}`}>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-mono text-yellow-400">{w.work_order_no}</p>
                <p className="text-xs text-zinc-300 truncate">{w.work_title}</p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className="text-xs text-red-400 font-mono">{w.days_overdue}d overdue</p>
                <p className="text-[10px] text-zinc-500">{w.priority}</p>
              </div>
            </button>
          ))}
        </ListCard>
        <ListCard title="Parts At/Below Reorder Point" testid="list-low-stock" onMore={() => navigate('/parts')} loading={loading} empty="No stock alerts.">
          {lowStock.map((p, i) => (
            <button key={p.part_number || i} onClick={() => navigate('/parts')} className="w-full text-left flex items-center justify-between gap-3 px-3 py-2 hover:bg-zinc-900 border-b border-zinc-900" data-testid={`stock-row-${i}`}>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-mono text-yellow-400">{p.part_number}</p>
                <p className="text-xs text-zinc-300 truncate">{p.description}</p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className="text-xs text-red-400 font-mono">On hand: {p.on_hand_quantity}</p>
                <p className="text-[10px] text-zinc-500">Reorder ≤ {p.reorder_point}</p>
              </div>
            </button>
          ))}
        </ListCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ExpirySummary title="PAT Test" Icon={Lightning} stats={kpi?.expiry_overview?.pat_test} route="/pat-tests" testid="expiry-pat" navigate={navigate} />
        <ExpirySummary title="Training" Icon={GraduationCap} stats={kpi?.expiry_overview?.training} route="/training" testid="expiry-training" navigate={navigate} />
        <ExpirySummary title="Tool Calibration" Icon={Toolbox} stats={kpi?.expiry_overview?.tool_calibration} route="/tools" testid="expiry-tool" navigate={navigate} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ListCard title="Upcoming Expiries" testid="list-upcoming-expiries" onMore={() => navigate('/due-expiring')} loading={loading} empty="No upcoming expiries.">
          {upcomingExpiring.map((it, i) => (
            <button key={`${it.type}-${it.id}-${i}`} onClick={() => navigate(it.link || '/due-expiring')} className="w-full text-left flex items-center justify-between gap-3 px-3 py-2 hover:bg-zinc-900 border-b border-zinc-900" data-testid={`upcoming-row-${i}`}>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] uppercase tracking-wider text-zinc-500">{String(it.type).replace('_', ' ')}</p>
                <p className="text-xs text-zinc-300 truncate">{it.title}</p>
              </div>
              <div className="text-right flex-shrink-0">
                <p className={`text-xs font-mono ${it.days_left < 0 ? 'text-red-400' : it.severity === 'critical' ? 'text-red-300' : it.severity === 'warning' ? 'text-yellow-400' : 'text-zinc-300'}`}>
                  {it.days_left < 0 ? `${Math.abs(it.days_left)}d ago` : `${it.days_left}d`}
                </p>
                <p className="text-[10px] text-zinc-500">{String(it.due_date).slice(0, 10)}</p>
              </div>
            </button>
          ))}
        </ListCard>
        <ListCard title="Critical Assets — Reliability KPIs" testid="list-reliability" onMore={() => navigate('/reliability')} loading={loading} empty="No critical assets configured.">
          <div className="overflow-x-auto px-2">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-[10px] uppercase tracking-wider text-zinc-500">
                  <th className="text-left py-2 px-2">Asset</th>
                  <th className="text-right py-2 px-2">Failures</th>
                  <th className="text-right py-2 px-2">MTBF</th>
                  <th className="text-right py-2 px-2">MTTR</th>
                  <th className="text-right py-2 px-2">Avail.</th>
                </tr>
              </thead>
              <tbody>
                {reliability.map((r) => (
                  <tr key={r.asset_id} className="border-t border-zinc-900" data-testid={`reliability-row-${r.asset_id}`}>
                    <td className="py-2 px-2 font-mono text-yellow-400">{r.asset_id}</td>
                    <td className="py-2 px-2 text-right font-mono text-zinc-300">{r.failures}</td>
                    <td className="py-2 px-2 text-right font-mono text-zinc-300">{r.mtbf_hours}</td>
                    <td className="py-2 px-2 text-right font-mono text-zinc-300">{r.mttr_hours}</td>
                    <td className={`py-2 px-2 text-right font-mono ${r.availability >= 95 ? 'text-green-400' : r.availability >= 80 ? 'text-yellow-400' : 'text-red-400'}`}>{r.availability}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ListCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <ChartCard title="Asset Criticality" testid="chart-criticality">
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie data={kpi?.by_criticality || []} dataKey="value" nameKey="name" outerRadius={70} label>
                {(kpi?.by_criticality || []).map((e, i) => <Cell key={i} fill={CRIT_COLOR[e.name] || COLORS[i % COLORS.length]} />)}
              </Pie>
              <Tooltip contentStyle={{ backgroundColor: '#0a0a0a', border: '1px solid #27272a', fontSize: 12 }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
        <div className="card p-4 col-span-2 grid grid-cols-2 gap-4" data-testid="kpi-side-stats">
          <SideStat label="Total Assets" value={k.asset_count || 0} Icon={Package} />
          <SideStat label="Critical Assets" value={k.critical_assets || 0} Icon={Warning} cls="text-red-400" />
          <SideStat label="Low Stock Parts" value={k.low_stock_parts || 0} Icon={Wrench} cls="text-yellow-400" />
          <SideStat label="Upcoming Expiries" value={(expiring.counts?.expired || 0) + (expiring.counts?.expiring_soon || 0)} Icon={Clock} cls="text-yellow-400" />
        </div>
      </div>
    </div>
  );
}

function FilterField({ label, testid, children }) {
  return (
    <div data-testid={testid}>
      <label className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1 block">{label}</label>
      {children}
    </div>
  );
}

function KpiCard({ label, value, icon: Icon, cls, testid }) {
  return (
    <div className={`card p-4 border-l-2 ${cls || ''}`} data-testid={testid}>
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
        <Icon size={16} className="opacity-70" />
      </div>
      <p className="text-2xl font-bold mt-2 font-mono break-all">{value}</p>
    </div>
  );
}

function ChartCard({ title, children, testid }) {
  return (
    <div className="card p-4" data-testid={testid}>
      <p className="text-xs uppercase tracking-wider text-zinc-400 mb-3">{title}</p>
      {children}
    </div>
  );
}

function ListCard({ title, children, onMore, loading, empty, testid }) {
  const hasChildren = React.Children.count(children) > 0;
  return (
    <div className="card" data-testid={testid}>
      <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
        <p className="text-xs uppercase tracking-wider text-zinc-400">{title}</p>
        {onMore && <button onClick={onMore} className="text-[10px] text-yellow-400 hover:underline">View all →</button>}
      </div>
      <div className="max-h-[360px] overflow-y-auto">
        {loading ? <p className="px-4 py-8 text-center text-xs text-zinc-500">Loading…</p>
          : !hasChildren ? <p className="px-4 py-8 text-center text-xs text-zinc-500">{empty}</p>
          : children}
      </div>
    </div>
  );
}

function ExpirySummary({ title, Icon, stats, route, testid, navigate }) {
  const s = stats || { valid: 0, expiring_soon: 0, expired: 0 };
  return (
    <button onClick={() => navigate(route)} className="card p-4 text-left hover:border-yellow-400/40 transition-colors w-full" data-testid={testid}>
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs uppercase tracking-wider text-zinc-400">{title}</p>
        <Icon size={16} className="text-yellow-400" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <div data-testid={`${testid}-valid`}>
          <p className="text-[10px] uppercase text-zinc-500">Valid</p>
          <p className="text-xl font-bold font-mono text-green-400">{s.valid}</p>
        </div>
        <div data-testid={`${testid}-expiring`}>
          <p className="text-[10px] uppercase text-zinc-500">Expiring</p>
          <p className="text-xl font-bold font-mono text-yellow-400">{s.expiring_soon}</p>
        </div>
        <div data-testid={`${testid}-expired`}>
          <p className="text-[10px] uppercase text-zinc-500">Expired</p>
          <p className="text-xl font-bold font-mono text-red-400">{s.expired}</p>
        </div>
      </div>
    </button>
  );
}

function SideStat({ label, value, Icon, cls }) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <p className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
        <Icon size={14} className={`opacity-70 ${cls || ''}`} />
      </div>
      <p className={`text-2xl font-bold mt-1 font-mono ${cls || ''}`}>{value}</p>
    </div>
  );
}

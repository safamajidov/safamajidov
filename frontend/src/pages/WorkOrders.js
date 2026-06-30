import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import DataModule from '../components/DataModule';
import { ClipboardText, CalendarBlank, Stack, Warning, Robot } from '@phosphor-icons/react';
import { toast } from 'sonner';

const UNITS = ['Days', 'Weeks', 'Months', 'Years'];

const buildConfig = (view) => ({
  resource: 'work-orders',
  reportsResource: 'work-orders',
  idKey: 'work_order_no',
  title: view === 'scheduled' ? 'Work Orders — Scheduled / Upcoming' : view === 'all' ? 'Work Orders — All' : 'Work Orders',
  extraQuery: { view },
  columns: [
    { key: 'request_no', label: 'Request No', filter: 'text' },
    { key: 'work_order_no', label: 'Work Order No', isId: true, filter: 'text', formHidden: true },
    { key: 'work_title', label: 'Work Title', required: true, filter: 'text' },
    { key: 'maintenance_type', label: 'Maintenance Type', required: true, type: 'select',
      options: ['Preventive', 'Predictive', 'Corrective', 'Inspection', 'Calibration', 'Project'],
      filter: 'select' },
    { key: 'work_type', label: 'Work Type', required: true, type: 'select',
      options: ['Routine', 'Emergency', 'Shutdown', 'Project'], filter: 'select' },
    { key: 'priority', label: 'Priority', required: true, type: 'select', default: 'Medium',
      options: ['Low', 'Medium', 'High', 'Critical'],
      statusColors: { Low: 'green', Medium: 'blue', High: 'yellow', Critical: 'red' }, filter: 'select' },
    { key: 'wo_status', label: 'WO Status', type: 'select', default: view === 'scheduled' ? 'Scheduled' : 'Open',
      options: ['Scheduled', 'Open', 'In Progress', 'Waiting Parts', 'On Hold', 'Completed', 'Closed', 'Cancelled'],
      statusColors: { Scheduled: 'purple', Open: 'blue', 'In Progress': 'yellow', 'Waiting Parts': 'purple', 'On Hold': 'zinc', Completed: 'green', Closed: 'green', Cancelled: 'red' }, filter: 'select' },
    { key: 'requested_by', label: 'Requested By', type: 'linked',
      linkedResource: 'employees', linkedIdField: 'employee_id', linkedLabelField: 'first_name', filter: 'text' },
    { key: 'assigned_to', label: 'Assigned To', type: 'linked',
      linkedResource: 'employees', linkedIdField: 'employee_id', linkedLabelField: 'first_name', filter: 'text' },
    { key: 'parent_asset_id', label: 'Parent Asset ID', required: true, type: 'linked',
      linkedResource: 'assets', linkedIdField: 'asset_id', linkedLabelField: 'description',
      autoFill: { description: 'asset_description', manufacturer: 'manufacturer', model: 'model', serial_number: 'serial_number', area_location_service: 'area_location_service' },
      filter: 'text' },
    { key: 'asset_sub_type_id', label: 'Asset Sub Type ID', type: 'linked',
      linkedResource: 'assets', linkedIdField: 'asset_id', linkedLabelField: 'description',
      // Filter sub-assets to children of the selected Parent Asset when available
      linkedFilter: (form, opts) => {
        const p = form.parent_asset_id;
        if (!p) return opts;
        const children = opts.filter((o) => o.parent_asset_id === p);
        return children.length > 0 ? children : opts;
      },
      autoFill: { description: 'asset_description', manufacturer: 'manufacturer', model: 'model', serial_number: 'serial_number', area_location_service: 'area_location_service' },
      filter: 'text' },
    { key: 'asset_description', label: 'Asset Description', filter: 'text' },
    { key: 'area_location_service', label: 'Area/Location/Service', filter: 'text' },
    { key: 'discipline', label: 'Discipline', type: 'select',
      options: ['Mechanical', 'Electrical', 'Instrumentation', 'Civil', 'HVAC'], filter: 'select' },
    { key: 'manufacturer', label: 'Manufacturer', filter: 'text' },
    { key: 'model', label: 'Model', filter: 'text' },
    { key: 'serial_number', label: 'Serial Number', filter: 'text' },
    { key: 'job_plan_file', label: 'Job Plan File', type: 'file' },
    { key: 'permit_no', label: 'Permit No', filter: 'text' },
    { key: 'isolation_no', label: 'Isolation No', filter: 'text' },
    // Frequency split into machine-readable value+unit + auto-computed label
    { key: 'frequency_value', label: 'Frequency Value', type: 'number', filter: 'text' },
    { key: 'frequency_unit', label: 'Frequency Unit', type: 'select', options: UNITS, filter: 'select' },
    { key: 'frequency', label: 'Frequency', type: 'computed', filter: 'text',
      computeFn: (f) => (f.frequency_value && f.frequency_unit) ? `${f.frequency_value} ${f.frequency_unit}` : (f.frequency || '') },
    { key: 'target_date', label: 'Target Date', type: 'date', filter: 'date' },
    { key: 'start_date', label: 'Start Date', type: 'date', filter: 'date' },
    { key: 'work_completion_date', label: 'Work Completion Date', type: 'date', filter: 'date' },
    { key: 'closed_by', label: 'Closed By', filter: 'text' },
    { key: 'man_hours', label: 'Man Hours', type: 'number', filter: 'text' },
    { key: 'downtime_hours', label: 'Downtime Hours', type: 'number', filter: 'text' },
    { key: 'operation_hours', label: 'Operation Hours', type: 'number', filter: 'text' },
    { key: 'materials', label: 'Materials', type: 'textarea' },
    { key: 'tools', label: 'Tools', type: 'textarea' },
    { key: 'report_file', label: 'Report File', type: 'file' },
    { key: 'prework_postwork_photo', label: 'PreWork/PostWork Photo', type: 'file' },
    { key: 'created_at', label: 'Created Date', type: 'date', filter: 'date', formHidden: true },
    { key: 'client_representative', label: 'Client Representative', filter: 'text' },
    { key: 'remarks', label: 'Remarks', type: 'textarea' },
  ],
  beforeSave: (form) => {
    const out = { ...form };
    if (out.parent_asset_id && !out.asset_ids) out.asset_ids = [out.parent_asset_id];
    // Backend re-normalises frequency, but include the label too for legacy consumers
    if (out.frequency_value && out.frequency_unit && !out.frequency) {
      out.frequency = `${out.frequency_value} ${out.frequency_unit}`;
    }
    return out;
  },
});

const TABS = [
  { id: 'active', label: 'Active', Icon: ClipboardText, hint: 'Open · In Progress · Waiting · On Hold · Completed · Closed' },
  { id: 'scheduled', label: 'Scheduled / Upcoming', Icon: CalendarBlank, hint: 'Future PM/PdM not yet released' },
  { id: 'all', label: 'All', Icon: Stack, hint: 'Every status' },
];

export default function WorkOrders() {
  const { api, user } = useAuth();
  const [view, setView] = useState('active');
  const [counters, setCounters] = useState(null);
  const [autoRunning, setAutoRunning] = useState(false);

  // Show what the next WO number per type would be
  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const { data } = await api.get('/api/work-orders/counters/status');
        if (!cancel) setCounters(data);
      } catch { /* ignore */ }
    })();
    return () => { cancel = true; };
  }, [api, view]);

  const isAdmin = ['Admin', 'Management'].includes(user?.role);

  const runAutomation = async () => {
    if (!window.confirm('Run the daily WO automation now? This will release due Scheduled WOs and flag overdue ones.')) return;
    setAutoRunning(true);
    try {
      const { data } = await api.post('/api/work-orders/run-automation');
      const released = data.released?.count || 0;
      const overdue = data.overdue?.updated || 0;
      toast.success(`Released ${released} · Overdue flagged ${overdue}`);
    } catch (e) {
      toast.error(e.response?.data?.detail || 'Run failed');
    } finally { setAutoRunning(false); }
  };

  return (
    <div className="space-y-4" data-testid="work-orders-page">
      {/* Tab bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3" data-testid="wo-tabs">
        <div className="flex gap-1 border-b border-zinc-800 -mb-px">
          {TABS.map((t) => {
            const active = view === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setView(t.id)}
                className={`px-4 py-2.5 text-xs uppercase tracking-wider flex items-center gap-2 border-b-2 transition-colors ${active ? 'border-yellow-400 text-yellow-400' : 'border-transparent text-zinc-400 hover:text-zinc-200'}`}
                data-testid={`wo-tab-${t.id}`}
                title={t.hint}
              >
                <t.Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>
        {isAdmin && (
          <button onClick={runAutomation} disabled={autoRunning} className="btn-secondary flex items-center gap-2 text-xs" data-testid="run-automation-btn">
            <Robot size={14} /> {autoRunning ? 'Running…' : 'Run Daily Automation'}
          </button>
        )}
      </div>

      {/* Counter info strip */}
      {counters && (
        <div className="flex items-center gap-4 text-[10px] uppercase tracking-wider text-zinc-500" data-testid="wo-counters">
          <span className="font-mono">Next numbers:</span>
          {Object.entries(counters).map(([mt, c]) => (
            <span key={mt} className="font-mono"><span className="text-yellow-400">{c.next}</span> <span className="text-zinc-500">({mt})</span></span>
          ))}
        </div>
      )}

      {view === 'scheduled' && (
        <div className="border border-purple-500/40 bg-purple-500/5 px-4 py-3 text-xs text-purple-200 flex items-start gap-2" data-testid="scheduled-banner">
          <Warning size={14} className="mt-0.5 flex-shrink-0" />
          <p>These are PM/PdM work orders auto-generated for the future. They are released into the Active list automatically when their Target Date is within 30 days, and an in-app chat alert is sent to the responsible team at that moment.</p>
        </div>
      )}

      <DataModule key={view} config={buildConfig(view)} />
    </div>
  );
}

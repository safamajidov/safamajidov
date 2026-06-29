import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { LinkSimple, CaretRight } from '@phosphor-icons/react';

function Section({ title, items, render, onNavigate, testid }) {
  return (
    <div className="mb-4" data-testid={`related-section-${testid}`}>
      <div className="flex items-center justify-between mb-2">
        <h5 className="text-[11px] uppercase tracking-wider text-yellow-400 font-semibold">{title} <span className="text-zinc-500">({items?.length || 0})</span></h5>
        {onNavigate && items?.length > 0 && (
          <button onClick={onNavigate} className="text-[10px] text-zinc-400 hover:text-yellow-400 uppercase tracking-wider flex items-center gap-1">View all <CaretRight size={10} /></button>
        )}
      </div>
      {(!items || items.length === 0) ? (
        <p className="text-xs text-zinc-600 italic">None</p>
      ) : (
        <div className="space-y-1 max-h-40 overflow-y-auto">
          {items.slice(0, 8).map((item, idx) => render(item, idx))}
        </div>
      )}
    </div>
  );
}

/**
 * Reusable "Related Items" panel.
 * Props: resourceType ("asset"|"part"|"employee"|"project"), resourceId
 * Shows cross-linked items fetched from /api/links/{resourceType}/{resourceId}.
 */
export default function RelatedItems({ resourceType, resourceId }) {
  const { api } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!resourceType || !resourceId) return;
    setLoading(true);
    api.get(`/api/links/${resourceType}/${encodeURIComponent(resourceId)}`)
      .then((r) => setData(r.data))
      .catch((e) => console.warn('related items load failed', e))
      .finally(() => setLoading(false));
  }, [api, resourceType, resourceId]);

  if (!resourceId) return null;
  if (loading) return <div className="text-xs text-zinc-500 p-2" data-testid="related-loading">Loading related…</div>;
  if (!data) return null;

  return (
    <div className="mt-6 pt-4 border-t border-zinc-800" data-testid={`related-items-${resourceType}-${resourceId}`}>
      <div className="flex items-center gap-2 mb-3">
        <LinkSimple size={14} className="text-yellow-400" />
        <h4 className="text-sm font-semibold uppercase tracking-wider">Related Items</h4>
      </div>

      {resourceType === 'asset' && (
        <>
          <Section title="Work Orders" items={data.work_orders} testid="work-orders"
            onNavigate={() => navigate(`/work-orders?asset=${resourceId}`)}
            render={(w, i) => (
              <button key={i} onClick={() => navigate('/work-orders')} className="w-full text-left p-2 bg-zinc-900 hover:bg-zinc-800 text-xs flex items-center justify-between" data-testid={`related-wo-${w.work_order_no}`}>
                <span className="font-mono text-yellow-400">{w.work_order_no}</span>
                <span className="text-zinc-400 truncate flex-1 mx-2">{w.work_title}</span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">{w.wo_status}</span>
              </button>
            )} />
          <Section title="Parts" items={data.parts} testid="parts"
            onNavigate={() => navigate('/parts')}
            render={(p, i) => (
              <button key={i} onClick={() => navigate('/parts')} className="w-full text-left p-2 bg-zinc-900 hover:bg-zinc-800 text-xs flex items-center justify-between" data-testid={`related-part-${p.part_number}`}>
                <span className="font-mono text-yellow-400">{p.part_number}</span>
                <span className="text-zinc-400 truncate flex-1 mx-2">{p.description}</span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">{p.stock_status}</span>
              </button>
            )} />
          <Section title="Child Assets" items={data.child_assets} testid="child-assets"
            onNavigate={() => navigate('/assets')}
            render={(a, i) => (
              <button key={i} onClick={() => navigate('/assets')} className="w-full text-left p-2 bg-zinc-900 hover:bg-zinc-800 text-xs flex items-center justify-between" data-testid={`related-child-${a.asset_id}`}>
                <span className="font-mono text-yellow-400">{a.asset_id}</span>
                <span className="text-zinc-400 truncate flex-1 mx-2">{a.description}</span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">{a.criticality}</span>
              </button>
            )} />
          <Section title="PAT Tests" items={data.pat_tests} testid="pat-tests"
            render={(p, i) => (
              <div key={i} className="p-2 bg-zinc-900 text-xs flex items-center justify-between" data-testid={`related-pat-${i}`}>
                <span className="font-mono text-yellow-400">{(p.test_date || '').slice(0, 10)}</span>
                <span className="text-zinc-400 truncate flex-1 mx-2">{p.equipment_name}</span>
                <span className={`text-[10px] uppercase tracking-wider ${p.test_result === 'PASS' ? 'text-green-400' : 'text-red-400'}`}>{p.test_result}</span>
              </div>
            )} />
          <Section title="Calibration" items={data.calibration} testid="calibration"
            render={(c, i) => (
              <div key={i} className="p-2 bg-zinc-900 text-xs flex items-center justify-between" data-testid={`related-cal-${i}`}>
                <span className="font-mono text-yellow-400">{(c.test_date || '').slice(0, 10)}</span>
                <span className="text-zinc-400 truncate flex-1 mx-2">→ {(c.next_calibration_date || '').slice(0, 10)}</span>
                <span className="text-[10px] uppercase tracking-wider">{c.result}</span>
              </div>
            )} />
        </>
      )}

      {resourceType === 'part' && (
        <>
          {data.parent_asset && (
            <Section title="Parent Asset" items={[data.parent_asset]} testid="parent-asset"
              render={(a, i) => (
                <button key={i} onClick={() => navigate('/assets')} className="w-full text-left p-2 bg-zinc-900 hover:bg-zinc-800 text-xs flex items-center justify-between" data-testid={`related-parent-${a.asset_id}`}>
                  <span className="font-mono text-yellow-400">{a.asset_id}</span>
                  <span className="text-zinc-400 truncate flex-1 mx-2">{a.description}</span>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500">{a.criticality}</span>
                </button>
              )} />
          )}
          <Section title="Order History" items={data.orders} testid="orders"
            onNavigate={() => navigate('/order-tracking')}
            render={(o, i) => (
              <div key={i} className="p-2 bg-zinc-900 text-xs" data-testid={`related-order-${o.msr_number}`}>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-yellow-400">{o.msr_number}</span>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500">{o.order_status}{o.auto_generated && ' · AUTO'}</span>
                </div>
                <p className="text-zinc-400 mt-0.5">Qty: {o.quantity} · ${o.cost || 0}</p>
              </div>
            )} />
        </>
      )}

      {resourceType === 'employee' && (
        <>
          {data.project && (
            <Section title="Project" items={[data.project]} testid="project"
              render={(p, i) => (
                <button key={i} onClick={() => navigate('/projects')} className="w-full text-left p-2 bg-zinc-900 hover:bg-zinc-800 text-xs flex items-center justify-between" data-testid={`related-project-${p.project_wbs}`}>
                  <span className="font-mono text-yellow-400">{p.project_wbs}</span>
                  <span className="text-zinc-400 truncate flex-1 mx-2">{p.project_name}</span>
                  <span className="text-[10px] uppercase tracking-wider text-zinc-500">{p.project_status}</span>
                </button>
              )} />
          )}
          <Section title="Assigned WOs" items={data.assigned_work_orders} testid="assigned-wos"
            onNavigate={() => navigate('/work-orders')}
            render={(w, i) => (
              <button key={i} onClick={() => navigate('/work-orders')} className="w-full text-left p-2 bg-zinc-900 hover:bg-zinc-800 text-xs flex items-center justify-between" data-testid={`related-empwo-${w.work_order_no}`}>
                <span className="font-mono text-yellow-400">{w.work_order_no}</span>
                <span className="text-zinc-400 truncate flex-1 mx-2">{w.work_title}</span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">{w.wo_status}</span>
              </button>
            )} />
          <Section title="Trainings" items={data.trainings} testid="trainings"
            onNavigate={() => navigate('/training')}
            render={(tr, i) => (
              <div key={i} className="p-2 bg-zinc-900 text-xs flex items-center justify-between" data-testid={`related-training-${i}`}>
                <span className="text-yellow-400 truncate flex-1">{tr.training_name}</span>
                <span className={`text-[10px] uppercase tracking-wider ${tr.status === 'Expired' ? 'text-red-400' : tr.status === 'Expiring Soon' ? 'text-yellow-400' : 'text-zinc-500'}`}>{tr.status}</span>
              </div>
            )} />
        </>
      )}

      {resourceType === 'project' && (
        <>
          <Section title="Employees" items={data.employees} testid="emps"
            onNavigate={() => navigate('/employees')}
            render={(e, i) => (
              <button key={i} onClick={() => navigate('/employees')} className="w-full text-left p-2 bg-zinc-900 hover:bg-zinc-800 text-xs flex items-center justify-between" data-testid={`related-prjemp-${e.employee_id}`}>
                <span className="font-mono text-yellow-400">{e.employee_id}</span>
                <span className="text-zinc-400 truncate flex-1 mx-2">{e.first_name} {e.last_name}</span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">{e.job_title}</span>
              </button>
            )} />
          <Section title="Assets" items={data.assets} testid="assets"
            onNavigate={() => navigate('/assets')}
            render={(a, i) => (
              <button key={i} onClick={() => navigate('/assets')} className="w-full text-left p-2 bg-zinc-900 hover:bg-zinc-800 text-xs flex items-center justify-between" data-testid={`related-prjast-${a.asset_id}`}>
                <span className="font-mono text-yellow-400">{a.asset_id}</span>
                <span className="text-zinc-400 truncate flex-1 mx-2">{a.description}</span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">{a.criticality}</span>
              </button>
            )} />
          <Section title="Work Orders" items={data.work_orders} testid="prjwo"
            onNavigate={() => navigate('/work-orders')}
            render={(w, i) => (
              <button key={i} onClick={() => navigate('/work-orders')} className="w-full text-left p-2 bg-zinc-900 hover:bg-zinc-800 text-xs flex items-center justify-between" data-testid={`related-prjwo-${w.work_order_no}`}>
                <span className="font-mono text-yellow-400">{w.work_order_no}</span>
                <span className="text-zinc-400 truncate flex-1 mx-2">{w.work_title}</span>
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">{w.wo_status}</span>
              </button>
            )} />
        </>
      )}
    </div>
  );
}

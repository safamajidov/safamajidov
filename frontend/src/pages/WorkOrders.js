import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLists } from '../contexts/ListsContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash, Kanban, ListBullets, Funnel, CheckSquare, X, MagnifyingGlass } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, TextArea, NumberInput, FormActions } from '../components/FormFields';
import FileAttachments from '../components/FileAttachments';
import QRCodeButton from '../components/QRCodeButton';
import CustomFieldsInputs from '../components/CustomFieldsInputs';
import Pagination from '../components/Pagination';
import { useDebounce } from '../hooks/useDebounce';

const STATUSES = ['Open', 'In Progress', 'Completed', 'Pending Approval', 'Closed'];

function WorkOrders() {
  const { api, user: currentUser } = useAuth();
  const { lists } = useLists();
  const { t } = useTranslation();
  const [workOrders, setWorkOrders] = useState([]);
  const [assets, setAssets] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 350);
  const [view, setView] = useState('list');
  const [modalOpen, setModalOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approvalTarget, setApprovalTarget] = useState(null);
  const [approvers, setApprovers] = useState([]);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [skip, setSkip] = useState(0);
  const [limit] = useState(25);
  const [total, setTotal] = useState(0);

  const loadList = useCallback(async () => {
    try {
      setLoading(true);
      const params = new URLSearchParams({ paged: '1', skip: String(skip), limit: String(limit) });
      if (statusFilter) params.set('status', statusFilter);
      if (debouncedSearch) params.set('q', debouncedSearch);
      const { data } = await api.get(`/api/work-orders?${params.toString()}`);
      setWorkOrders(data.items || []);
      setTotal(data.total || 0);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [api, skip, limit, statusFilter, debouncedSearch]);

  const loadAux = useCallback(async () => {
    try {
      const [ast, usr] = await Promise.all([api.get('/api/assets'), api.get('/api/users')]);
      setAssets(Array.isArray(ast.data) ? ast.data : (ast.data.items || []));
      setUsers(usr.data);
    } catch (e) { /* ignore */ }
  }, [api]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadAux(); }, [loadAux]);
  useEffect(() => { setSkip(0); }, [statusFilter, debouncedSearch]);

  const loadAll = () => { loadList(); loadAux(); };

  const openCreate = () => {
    setEditing(null);
    setForm({ priority: 'Medium', maintenance_type: 'Preventive', work_type: 'Inspection', asset_ids: [], assigned_to_team: [] });
    setModalOpen(true);
  };

  const openEdit = (wo) => {
    setEditing(wo);
    setForm({ ...wo, asset_ids: wo.asset_ids || (wo.asset_id ? [wo.asset_id] : []), assigned_to_team: wo.assigned_to_team || [] });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.asset_ids || form.asset_ids.length === 0) {
      alert('Please select at least one asset');
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        const { work_order_no, _id, ...payload } = form;
        await api.put(`/api/work-orders/${editing.work_order_no}`, payload);
      } else {
        await api.post('/api/work-orders', form);
      }
      setModalOpen(false);
      loadAll();
    } catch (err) {
      alert(err.response?.data?.detail || 'Save failed');
    } finally { setSaving(false); }
  };

  const handleDelete = async (wo) => {
    if (!window.confirm(`Delete ${wo}?`)) return;
    try { await api.delete(`/api/work-orders/${wo}`); loadAll(); }
    catch (err) { alert(err.response?.data?.detail || 'Delete failed'); }
  };

  const handleStatusChange = async (wo, newStatus) => {
    if (newStatus === 'Closed') {
      const target = workOrders.find(w => w.work_order_no === wo);
      setApprovalTarget(target);
      setApprovers([]);
      setApprovalOpen(true);
      return;
    }
    try {
      await api.put(`/api/work-orders/${wo}`, { wo_status: newStatus });
      loadAll();
    } catch (err) { alert(err.response?.data?.detail || 'Update failed'); }
  };

  const requestClosure = async () => {
    if (approvers.length < 1) {
      alert('Select at least one approver');
      return;
    }
    try {
      await api.post('/api/approvals/request', {
        resource_type: 'work_order',
        resource_id: approvalTarget.work_order_no,
        approvers,
        notes: 'Work Order closure approval request'
      });
      setApprovalOpen(false);
      loadAll();
      alert('Closure approval requested. Awaiting decision from approvers.');
    } catch (err) {
      alert(err.response?.data?.detail || 'Failed');
    }
  };

  const toggleAsset = async (assetId) => {
    const ids = form.asset_ids || [];
    if (ids.includes(assetId)) {
      const remaining = ids.filter(a => a !== assetId);
      const next = { ...form, asset_ids: remaining };
      if (remaining.length === 0) {
        // Clear auto-filled fields
        next.asset_description = '';
        next.manufacturer = '';
        next.model = '';
        next.serial_number = '';
        next.area_location_service = '';
        next.discipline = next.discipline || '';
      }
      setForm(next);
    } else {
      const newIds = [...ids, assetId];
      const next = { ...form, asset_ids: newIds };
      // Auto-fill from first asset
      if (newIds.length === 1) {
        try {
          const { data } = await api.get(`/api/lookup/asset/${encodeURIComponent(assetId)}`);
          next.asset_description = data.description || '';
          next.manufacturer = data.manufacturer || next.manufacturer || '';
          next.model = data.model || next.model || '';
          next.serial_number = data.serial_number || next.serial_number || '';
          next.area_location_service = data.area_location_service || next.area_location_service || '';
          next.discipline = data.discipline || next.discipline || '';
          if (!next.parent_asset_id) next.parent_asset_id = data.parent_asset_id || assetId;
          if (!next.asset_sub_type_id) next.asset_sub_type_id = data.asset_sub_type_id || '';
          if (!next.project_wbs && data.project_wbs) next.project_wbs = data.project_wbs;
        } catch (e) { console.warn('asset lookup failed', e); }
      }
      setForm(next);
    }
  };

  const toggleTeamMember = (email) => {
    const team = form.assigned_to_team || [];
    if (team.includes(email)) {
      setForm({ ...form, assigned_to_team: team.filter(t => t !== email) });
    } else {
      setForm({ ...form, assigned_to_team: [...team, email] });
    }
  };

  const toggleApprover = (email) => {
    if (approvers.includes(email)) setApprovers(approvers.filter(a => a !== email));
    else setApprovers([...approvers, email]);
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  const renderKanban = () => (
    <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3">
      {STATUSES.map((status) => {
        const items = workOrders.filter(w => w.wo_status === status);
        return (
          <div key={status} className="kanban-column" data-testid={`kanban-col-${status.toLowerCase().replace(/ /g, '-')}`}>
            <div className="flex items-center justify-between mb-3 pb-2 border-b border-zinc-800">
              <h3 className="text-xs uppercase tracking-wider font-semibold text-zinc-400">{status}</h3>
              <span className="text-xs font-mono text-zinc-500">{items.length}</span>
            </div>
            {items.map(wo => (
              <div key={wo.work_order_no} className="kanban-card" onClick={() => openEdit(wo)}>
                <p className="font-mono text-xs text-yellow-400 mb-1">{wo.work_order_no}</p>
                <p className="text-sm font-semibold mb-2">{wo.work_title}</p>
                <div className="flex items-center justify-between text-xs">
                  <span className={`px-2 py-0.5 ${
                    wo.priority === 'Critical' ? 'bg-red-500/20 text-red-400' :
                    wo.priority === 'High' ? 'bg-yellow-500/20 text-yellow-400' :
                    'bg-zinc-800 text-zinc-300'
                  }`}>{wo.priority}</span>
                  <span className="text-zinc-500">{wo.maintenance_type}</span>
                </div>
                {(wo.asset_ids?.length > 1) && (
                  <p className="text-xs text-zinc-500 mt-2" data-testid={`wo-asset-count-${wo.work_order_no}`}>{wo.asset_ids.length} assets</p>
                )}
                {wo.assigned_to && <p className="text-xs text-zinc-500 mt-1 truncate">{wo.assigned_to}</p>}
              </div>
            ))}
            {items.length === 0 && <p className="text-xs text-zinc-600 text-center mt-4">No items</p>}
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-6" data-testid="work-orders-page">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('workOrders')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{total} items{debouncedSearch ? ` (search: "${debouncedSearch}")` : ''}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex border border-zinc-800">
            <button onClick={() => setView('list')} className={`p-2 ${view === 'list' ? 'bg-yellow-400 text-black' : 'bg-zinc-900 text-zinc-400'}`} data-testid="view-list-btn"><ListBullets size={18} /></button>
            <button onClick={() => setView('kanban')} className={`p-2 ${view === 'kanban' ? 'bg-yellow-400 text-black' : 'bg-zinc-900 text-zinc-400'}`} data-testid="view-kanban-btn"><Kanban size={18} /></button>
          </div>
          <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-work-order-btn">
            <Plus size={18} weight="bold" /> {t('createWorkOrder')}
          </button>
        </div>
      </div>

      {view === 'list' && (
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          <div className="relative flex-1 min-w-0">
            <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input-field w-full pl-9"
              data-testid="wo-search-input"
            />
          </div>
          <div className="flex items-center gap-3 overflow-x-auto">
            <Funnel size={18} className="text-zinc-400 flex-shrink-0" />
            <div className="flex gap-2 flex-nowrap">
              <button onClick={() => setStatusFilter('')} className={`px-3 py-1.5 text-sm transition-colors whitespace-nowrap ${statusFilter === '' ? 'bg-yellow-400 text-black font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}>All</button>
              {STATUSES.map(s => (
                <button key={s} onClick={() => setStatusFilter(s)} className={`px-3 py-1.5 text-sm transition-colors whitespace-nowrap ${statusFilter === s ? 'bg-yellow-400 text-black font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}>{s}</button>
              ))}
            </div>
          </div>
        </div>
      )}

      {view === 'list' ? (
        <div className="card p-4 md:p-6">
          {workOrders.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-zinc-800 text-zinc-400">
                    <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('workOrderNumber')}</th>
                    <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('workTitle')}</th>
                    <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Assets</th>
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
                      <td className="py-2 px-3 text-xs text-zinc-400 font-mono">
                        {(wo.asset_ids?.length ? wo.asset_ids : [wo.asset_id]).slice(0, 2).join(', ')}
                        {wo.asset_ids?.length > 2 && <span className="text-yellow-400"> +{wo.asset_ids.length - 2}</span>}
                        {wo.asset_ids?.length > 1 && (
                          <span className="ml-2 px-1.5 py-0.5 bg-yellow-500/10 text-yellow-400 text-[10px] uppercase tracking-wider" data-testid={`wo-asset-count-${wo.work_order_no}`}>
                            {wo.asset_ids.length} assets
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <span className={`text-xs px-2 py-1 ${wo.priority === 'Critical' ? 'bg-red-500/20 text-red-400' : wo.priority === 'High' ? 'bg-yellow-500/20 text-yellow-400' : 'bg-zinc-800 text-zinc-300'}`}>{wo.priority}</span>
                      </td>
                      <td className="py-2 px-3 text-zinc-400 text-xs">{wo.assigned_to || '-'}</td>
                      <td className="py-2 px-3">
                        <select value={wo.wo_status} onChange={(e) => handleStatusChange(wo.work_order_no, e.target.value)} className="bg-zinc-800 text-xs px-2 py-1 border-0 focus:ring-1 focus:ring-yellow-400" disabled={wo.wo_status === 'Pending Approval' || wo.wo_status === 'Closed'}>
                          {['Open', 'In Progress', 'Completed', 'Pending Approval', 'Closed', 'On Hold', 'Canceled'].map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <QRCodeButton resourceType="work-order" resourceId={wo.work_order_no} label={wo.work_title} />
                          <button onClick={() => openEdit(wo)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`edit-wo-${wo.work_order_no}`}><Pencil size={16} /></button>
                          <button onClick={() => handleDelete(wo.work_order_no)} className="p-1.5 text-zinc-400 hover:text-red-400"><Trash size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination skip={skip} limit={limit} total={total} onChange={({ skip: s }) => setSkip(s)} />
        </div>
      ) : renderKanban()}

      {/* Create/Edit Modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `${t('edit')}: ${editing.work_order_no}` : t('createWorkOrder')} size="xl">
        <form onSubmit={handleSave} data-testid="work-order-form">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label={t('workTitle')} required>
              <TextInput value={form.work_title} onChange={(v) => setForm({...form, work_title: v})} required />
            </FormField>
            <FormField label={t('maintenanceType')} required>
              <Select value={form.maintenance_type} onChange={(v) => setForm({...form, maintenance_type: v})} options={lists.maintenance_types || []} required disabled={!!editing} />
            </FormField>
            <FormField label={t('workType')} required>
              <Select value={form.work_type} onChange={(v) => setForm({...form, work_type: v})} options={lists.work_types || []} required />
            </FormField>
            <FormField label={t('priority')} required>
              <Select value={form.priority} onChange={(v) => setForm({...form, priority: v})} options={lists.priorities || []} required />
            </FormField>
            <FormField label={t('targetDate')}>
              <TextInput type="date" value={form.target_date?.slice(0,10)} onChange={(v) => setForm({...form, target_date: v})} />
            </FormField>
            <FormField label="Frequency">
              <Select value={form.frequency} onChange={(v) => setForm({...form, frequency: v})} options={lists.frequencies || []} />
            </FormField>
            <FormField label={t('estimatedCost') || 'Est. Hours'}>
              <NumberInput step="0.5" value={form.estimated_hours} onChange={(v) => setForm({...form, estimated_hours: v})} />
            </FormField>
            <FormField label="Project WBS">
              <Select value={form.project_wbs} onChange={(v) => setForm({...form, project_wbs: v})} options={lists.project_wbs_list || []} />
            </FormField>

            {/* Multi-asset selector */}
            <div className="md:col-span-2">
              <FormField label={`Assets (${form.asset_ids?.length || 0} selected)`} required>
                <div className="border border-zinc-800 max-h-48 overflow-y-auto bg-zinc-900">
                  {assets.map(a => (
                    <label key={a.asset_id} className="flex items-center gap-2 px-3 py-2 hover:bg-zinc-800 cursor-pointer text-sm">
                      <input type="checkbox" checked={form.asset_ids?.includes(a.asset_id) || false} onChange={() => toggleAsset(a.asset_id)} disabled={!!editing} />
                      <span className="font-mono text-xs text-yellow-400 w-24">{a.asset_id}</span>
                      <span className="flex-1 truncate">{a.description}</span>
                      <span className="text-xs text-zinc-500">{a.location || '-'}</span>
                    </label>
                  ))}
                </div>
              </FormField>
            </div>

            {/* Single primary assignee */}
            <FormField label={t('assignedTo')}>
              <Select value={form.assigned_to} onChange={(v) => setForm({...form, assigned_to: v})} options={users.map(u => u.email)} />
            </FormField>

            {/* Multi-team selector */}
            <div className="md:col-span-1">
              <FormField label={`Additional Team (${form.assigned_to_team?.length || 0})`}>
                <div className="border border-zinc-800 max-h-32 overflow-y-auto bg-zinc-900">
                  {users.map(u => (
                    <label key={u._id} className="flex items-center gap-2 px-3 py-1.5 hover:bg-zinc-800 cursor-pointer text-xs">
                      <input type="checkbox" checked={form.assigned_to_team?.includes(u.email) || false} onChange={() => toggleTeamMember(u.email)} />
                      <span className="font-mono">{u.email}</span>
                    </label>
                  ))}
                </div>
              </FormField>
            </div>

            <div className="md:col-span-2">
              <FormField label={t('description')}>
                <TextArea value={form.description} onChange={(v) => setForm({...form, description: v})} />
              </FormField>
            </div>

            {editing && (
              <>
                <div className="md:col-span-2">
                  <FormField label="Remarks / Notes">
                    <TextArea value={form.remarks} onChange={(v) => setForm({...form, remarks: v})} />
                  </FormField>
                </div>
                <FormField label="Failure Mode">
                  <TextInput value={form.failure_mode} onChange={(v) => setForm({...form, failure_mode: v})} />
                </FormField>
                <FormField label="Root Cause">
                  <TextInput value={form.root_cause} onChange={(v) => setForm({...form, root_cause: v})} />
                </FormField>
                <div className="md:col-span-2">
                  <FormField label="Corrective Action">
                    <TextArea value={form.corrective_action} onChange={(v) => setForm({...form, corrective_action: v})} />
                  </FormField>
                </div>
                <FormField label="Man Hours">
                  <NumberInput step="0.5" value={form.man_hours} onChange={(v) => setForm({...form, man_hours: v})} />
                </FormField>
                <FormField label="Actual Cost">
                  <NumberInput step="0.01" value={form.actual_cost} onChange={(v) => setForm({...form, actual_cost: v})} />
                </FormField>
              </>
            )}
            <CustomFieldsInputs resourceType="work_order" form={form} setForm={setForm} />
          </div>

          {editing && (
            <div className="mt-6 pt-6 border-t border-zinc-800">
              <FileAttachments resourceType="work_order" resourceId={editing.work_order_no} />
            </div>
          )}

          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
      </Modal>

      {/* Approval Request Modal */}
      <Modal isOpen={approvalOpen} onClose={() => setApprovalOpen(false)} title="Request Closure Approval">
        <div className="space-y-4">
          <p className="text-sm text-zinc-400">
            Work Order <span className="font-mono text-yellow-400">{approvalTarget?.work_order_no}</span> requires multi-level approval before closing.
            Select supervisors/managers who must approve:
          </p>
          
          <div className="border border-zinc-800 max-h-64 overflow-y-auto">
            {users.filter(u => ['Admin', 'Manager', 'Supervisor'].includes(u.role) && u.email !== currentUser?.email).map(u => (
              <label key={u._id} className="flex items-center gap-2 px-3 py-2 hover:bg-zinc-800 cursor-pointer text-sm border-b border-zinc-800">
                <input type="checkbox" checked={approvers.includes(u.email)} onChange={() => toggleApprover(u.email)} data-testid={`approver-${u.email}`} />
                <span className="font-mono text-xs">{u.email}</span>
                <span className="ml-auto text-xs px-2 py-0.5 bg-yellow-500/10 text-yellow-400">{u.role}</span>
              </label>
            ))}
          </div>
          
          <p className="text-xs text-zinc-500">{approvers.length} approver(s) selected. All must approve for WO to be closed.</p>
          
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-800">
            <button onClick={() => setApprovalOpen(false)} className="btn-secondary">Cancel</button>
            <button onClick={requestClosure} className="btn-primary flex items-center gap-2" data-testid="request-closure-btn">
              <CheckSquare size={16} /> Request Approval
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default WorkOrders;

import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLists } from '../contexts/ListsContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash, Kanban, ListBullets, Funnel } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, TextArea, FormActions } from '../components/FormFields';

const STATUSES = ['Open', 'In Progress', 'Completed', 'Closed'];

function WorkOrders() {
  const { api } = useAuth();
  const { lists } = useLists();
  const { t } = useTranslation();
  const [workOrders, setWorkOrders] = useState([]);
  const [assets, setAssets] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [view, setView] = useState('list');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { loadAll(); }, [statusFilter]);

  const loadAll = async () => {
    try {
      const url = statusFilter ? `/api/work-orders?status=${statusFilter}` : '/api/work-orders';
      const [wos, ast, usr] = await Promise.all([
        api.get(url),
        api.get('/api/assets'),
        api.get('/api/users')
      ]);
      setWorkOrders(wos.data);
      setAssets(ast.data);
      setUsers(usr.data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const openCreate = () => {
    setEditing(null);
    setForm({ priority: 'Medium', maintenance_type: 'Preventive', work_type: 'Inspection' });
    setModalOpen(true);
  };

  const openEdit = (wo) => {
    setEditing(wo);
    setForm({ ...wo });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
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
    try {
      await api.put(`/api/work-orders/${wo}`, { wo_status: newStatus });
      loadAll();
    } catch (err) { alert(err.response?.data?.detail || 'Update failed'); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  const renderKanban = () => (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
      {STATUSES.map((status) => {
        const items = workOrders.filter(w => w.wo_status === status);
        return (
          <div key={status} className="kanban-column" data-testid={`kanban-col-${status.toLowerCase().replace(' ', '-')}`}>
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
                {wo.assigned_to && <p className="text-xs text-zinc-500 mt-2 truncate">{wo.assigned_to}</p>}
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
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('workOrders')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{workOrders.length} items</p>
        </div>
        <div className="flex items-center gap-2">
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
        <div className="flex items-center gap-3">
          <Funnel size={18} className="text-zinc-400" />
          <div className="flex gap-2 flex-wrap">
            <button onClick={() => setStatusFilter('')} className={`px-3 py-1.5 text-sm transition-colors ${statusFilter === '' ? 'bg-yellow-400 text-black font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}>All</button>
            {STATUSES.map(s => (
              <button key={s} onClick={() => setStatusFilter(s)} className={`px-3 py-1.5 text-sm transition-colors ${statusFilter === s ? 'bg-yellow-400 text-black font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}>{s}</button>
            ))}
          </div>
        </div>
      )}

      {view === 'list' ? (
        <div className="card p-6">
          {workOrders.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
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
                      <td className="py-2 px-3"><span className="text-xs px-2 py-1 bg-zinc-800 text-zinc-300">{wo.maintenance_type}</span></td>
                      <td className="py-2 px-3">
                        <span className={`text-xs px-2 py-1 ${wo.priority === 'Critical' ? 'bg-red-500/20 text-red-400' : wo.priority === 'High' ? 'bg-yellow-500/20 text-yellow-400' : 'bg-zinc-800 text-zinc-300'}`}>{wo.priority}</span>
                      </td>
                      <td className="py-2 px-3 text-zinc-400">{wo.assigned_to || '-'}</td>
                      <td className="py-2 px-3">
                        <select value={wo.wo_status} onChange={(e) => handleStatusChange(wo.work_order_no, e.target.value)} className="bg-zinc-800 text-xs px-2 py-1 border-0 focus:ring-1 focus:ring-yellow-400">
                          {['Open', 'In Progress', 'Completed', 'Closed', 'On Hold', 'Canceled'].map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => openEdit(wo)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`edit-wo-${wo.work_order_no}`}><Pencil size={16} /></button>
                          <button onClick={() => handleDelete(wo.work_order_no)} className="p-1.5 text-zinc-400 hover:text-red-400" data-testid={`delete-wo-${wo.work_order_no}`}><Trash size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : renderKanban()}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `${t('edit')}: ${editing.work_order_no}` : t('createWorkOrder')} size="lg">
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
            <FormField label={t('assets')} required>
              <Select value={form.asset_id} onChange={(v) => setForm({...form, asset_id: v})} options={assets.map(a => ({ value: a.asset_id, label: `${a.asset_id} - ${a.description}` }))} required disabled={!!editing} />
            </FormField>
            <FormField label={t('assignedTo')}>
              <Select value={form.assigned_to} onChange={(v) => setForm({...form, assigned_to: v})} options={users.map(u => u.email)} />
            </FormField>
            <FormField label="Frequency">
              <Select value={form.frequency} onChange={(v) => setForm({...form, frequency: v})} options={lists.frequencies || []} />
            </FormField>
            <FormField label={t('targetDate')}>
              <TextInput type="date" value={form.target_date?.slice(0,10)} onChange={(v) => setForm({...form, target_date: v})} />
            </FormField>
            {editing && (
              <FormField label={t('status')}>
                <Select value={form.wo_status} onChange={(v) => setForm({...form, wo_status: v})} options={lists.wo_statuses || []} />
              </FormField>
            )}
            <div className="md:col-span-2">
              <FormField label={t('description')}>
                <TextArea value={form.description} onChange={(v) => setForm({...form, description: v})} />
              </FormField>
            </div>
            {editing && (
              <div className="md:col-span-2">
                <FormField label="Remarks">
                  <TextArea value={form.remarks} onChange={(v) => setForm({...form, remarks: v})} />
                </FormField>
              </div>
            )}
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
      </Modal>
    </div>
  );
}

export default WorkOrders;

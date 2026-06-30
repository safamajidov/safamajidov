import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLists } from '../contexts/ListsContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, NumberInput, FormActions } from '../components/FormFields';
import RelatedItems from '../components/RelatedItems';
import CustomFieldsInputs from '../components/CustomFieldsInputs';

function Employees() {
  const { api } = useAuth();
  const { lists } = useLists();
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [projectOptions, setProjectOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); loadProjects(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/employees'); setItems(data); }
    catch (e) { console.error(e); } finally { setLoading(false); }
  };
  const loadProjects = async () => {
    try { const { data } = await api.get('/api/projects'); setProjectOptions(data.map((p) => p.project_wbs)); }
    catch (e) { /* ignore */ }
  };

  const openCreate = () => { setEditing(null); setForm({ employment_status: 'Active' }); setModalOpen(true); };
  const openEdit = (x) => { setEditing(x); setForm({ ...x }); setModalOpen(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const { employee_id, email, ...payload } = form;
        await api.put(`/api/employees/${editing.employee_id}`, payload);
      } else {
        await api.post('/api/employees', form);
      }
      setModalOpen(false); load();
    } catch (err) { alert(err.response?.data?.detail || 'Save failed'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(`Delete ${id}?`)) return;
    try { await api.delete(`/api/employees/${id}`); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Delete failed'); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="employees-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('employees')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{items.length} items</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-employee-btn">
          <Plus size={18} weight="bold" /> {t('create')}
        </button>
      </div>

      <div className="card p-6">
        {items.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('employeeId')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('firstName')} {t('lastName')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('email')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('jobTitle')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('department')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((e) => (
                  <tr key={e.employee_id} className="table-row">
                    <td className="py-2 px-3 font-mono">{e.employee_id}</td>
                    <td className="py-2 px-3">{e.first_name} {e.last_name}</td>
                    <td className="py-2 px-3 text-zinc-400 font-mono text-xs">{e.email}</td>
                    <td className="py-2 px-3 text-zinc-400">{e.job_title || '-'}</td>
                    <td className="py-2 px-3 text-zinc-400">{e.department || '-'}</td>
                    <td className="py-2 px-3"><span className="text-xs px-2 py-1 bg-zinc-800 text-zinc-300">{e.employment_status}</span></td>
                    <td className="py-2 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(e)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`edit-employee-${e.employee_id}`}><Pencil size={16} /></button>
                        <button onClick={() => handleDelete(e.employee_id)} className="p-1.5 text-zinc-400 hover:text-red-400" data-testid={`delete-employee-${e.employee_id}`}><Trash size={16} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `${t('edit')}: ${editing.employee_id}` : t('create') + ' ' + t('employees')} size="lg">
        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label={t('employeeId')} required><TextInput value={form.employee_id} onChange={(v) => setForm({...form, employee_id: v})} required disabled={!!editing} /></FormField>
            <FormField label={t('email')} required><TextInput type="email" value={form.email} onChange={(v) => setForm({...form, email: v})} required disabled={!!editing} /></FormField>
            <FormField label={t('firstName')} required><TextInput value={form.first_name} onChange={(v) => setForm({...form, first_name: v})} required /></FormField>
            <FormField label={t('lastName')} required><TextInput value={form.last_name} onChange={(v) => setForm({...form, last_name: v})} required /></FormField>
            <FormField label={t('jobTitle')}><TextInput value={form.job_title} onChange={(v) => setForm({...form, job_title: v})} /></FormField>
            <FormField label={t('department')}><Select value={form.department} onChange={(v) => setForm({...form, department: v})} options={lists.departments || []} /></FormField>
            <FormField label={t('shiftType')}><Select value={form.shift_type} onChange={(v) => setForm({...form, shift_type: v})} options={lists.shift_types || []} /></FormField>
            <FormField label={t('workLocation')}><Select value={form.work_location} onChange={(v) => setForm({...form, work_location: v})} options={lists.work_locations || []} /></FormField>
            <FormField label={t('phone')}><TextInput value={form.phone} onChange={(v) => setForm({...form, phone: v})} /></FormField>
            <FormField label={t('hireDate')}><TextInput type="date" value={form.hire_date?.slice(0,10)} onChange={(v) => setForm({...form, hire_date: v})} /></FormField>
            <FormField label="Hourly Rate"><NumberInput step="0.01" value={form.hourly_rate} onChange={(v) => setForm({...form, hourly_rate: v})} /></FormField>
            <FormField label={t('status')}><Select value={form.employment_status} onChange={(v) => setForm({...form, employment_status: v})} options={['Active', 'Inactive', 'On Leave', 'Terminated']} /></FormField>
            <FormField label={t('projectWbs')}>
              <Select value={form.project_wbs || ''} onChange={async (v) => {
                let upd = { ...form, project_wbs: v };
                if (v) {
                  try { const { data } = await api.get(`/api/lookup/project/${encodeURIComponent(v)}`);
                    upd.project_name = data.project_name; upd.client = data.client;
                  } catch (e) { /* ignore */ }
                }
                setForm(upd);
              }} options={projectOptions} />
            </FormField>
            <FormField label="Cost Center"><TextInput value={form.cost_center} onChange={(v) => setForm({...form, cost_center: v})} /></FormField>
            <FormField label="Reporting Manager"><TextInput value={form.reporting_manager} onChange={(v) => setForm({...form, reporting_manager: v})} /></FormField>
            <CustomFieldsInputs resourceType="employee" form={form} setForm={setForm} />
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
        {editing && (
          <div className="mt-2 pt-4 border-t border-zinc-800">
            <RelatedItems resourceType="employee" resourceId={editing.employee_id} />
          </div>
        )}
      </Modal>
    </div>
  );
}

export default Employees;

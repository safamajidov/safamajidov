import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, TextArea, FormActions } from '../components/FormFields';
import RelatedItems from '../components/RelatedItems';
import CustomFieldsInputs from '../components/CustomFieldsInputs';

function Projects() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/projects'); setItems(data); }
    catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const openCreate = () => { setEditing(null); setForm({ project_status: 'Active' }); setModalOpen(true); };
  const openEdit = (x) => { setEditing(x); setForm({ ...x }); setModalOpen(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const { project_wbs, ...payload } = form;
        await api.put(`/api/projects/${editing.project_wbs}`, payload);
      } else await api.post('/api/projects', form);
      setModalOpen(false); load();
    } catch (err) { alert(err.response?.data?.detail || 'Save failed'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(`Delete ${id}?`)) return;
    try { await api.delete(`/api/projects/${id}`); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Delete failed'); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="projects-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('projects')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{items.length} items</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-project-btn">
          <Plus size={18} weight="bold" /> {t('create')}
        </button>
      </div>

      <div className="card p-6">
        {items.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('projectWbs')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('projectName')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('client')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('location')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('projectManager')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.project_wbs} className="table-row">
                    <td className="py-2 px-3 font-mono">{p.project_wbs}</td>
                    <td className="py-2 px-3">{p.project_name}</td>
                    <td className="py-2 px-3 text-zinc-400">{p.client || '-'}</td>
                    <td className="py-2 px-3 text-zinc-400">{p.location || '-'}</td>
                    <td className="py-2 px-3 text-zinc-400">{p.project_manager || '-'}</td>
                    <td className="py-2 px-3"><span className="text-xs px-2 py-1 bg-zinc-800 text-zinc-300">{p.project_status}</span></td>
                    <td className="py-2 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button onClick={() => openEdit(p)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`edit-project-${p.project_wbs}`}><Pencil size={16} /></button>
                        <button onClick={() => handleDelete(p.project_wbs)} className="p-1.5 text-zinc-400 hover:text-red-400" data-testid={`delete-project-${p.project_wbs}`}><Trash size={16} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `${t('edit')}: ${editing.project_wbs}` : t('create') + ' ' + t('projects')} size="lg">
        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label={t('projectWbs')} required><TextInput value={form.project_wbs} onChange={(v) => setForm({...form, project_wbs: v})} required disabled={!!editing} /></FormField>
            <FormField label={t('projectName')} required><TextInput value={form.project_name} onChange={(v) => setForm({...form, project_name: v})} required /></FormField>
            <FormField label={t('client')}><TextInput value={form.client} onChange={(v) => setForm({...form, client: v})} /></FormField>
            <FormField label={t('location')}><TextInput value={form.location} onChange={(v) => setForm({...form, location: v})} /></FormField>
            <FormField label={t('projectManager')}><TextInput value={form.project_manager} onChange={(v) => setForm({...form, project_manager: v})} /></FormField>
            <FormField label={t('status')}><Select value={form.project_status} onChange={(v) => setForm({...form, project_status: v})} options={['Active', 'On Hold', 'Completed', 'Canceled']} /></FormField>
            <FormField label={t('startDate')}><TextInput type="date" value={form.start_date?.slice(0,10)} onChange={(v) => setForm({...form, start_date: v})} /></FormField>
            <FormField label={t('endDate')}><TextInput type="date" value={form.end_date?.slice(0,10)} onChange={(v) => setForm({...form, end_date: v})} /></FormField>
            <div className="md:col-span-2"><FormField label={t('description')}><TextArea value={form.description} onChange={(v) => setForm({...form, description: v})} /></FormField></div>
            <div className="md:col-span-2"><FormField label="Document Folder Path"><TextInput value={form.document_folder_path} onChange={(v) => setForm({...form, document_folder_path: v})} /></FormField></div>
            <CustomFieldsInputs resourceType="project" form={form} setForm={setForm} />
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
        {editing && (
          <div className="mt-2 pt-4 border-t border-zinc-800">
            <RelatedItems resourceType="project" resourceId={editing.project_wbs} />
          </div>
        )}
      </Modal>
    </div>
  );
}

export default Projects;

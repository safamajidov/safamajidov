import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Plus, Trash } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, NumberInput, Select, FormActions } from '../components/FormFields';

function Tools() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/tools'); setItems(data); }
    catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const openCreate = () => { setForm({ calibration_required: false }); setModalOpen(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try { await api.post('/api/tools', form); setModalOpen(false); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Save failed'); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="tools-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('tools')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{items.length} items</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-tool-btn">
          <Plus size={18} weight="bold" /> {t('create')}
        </button>
      </div>

      <div className="card p-6">
        {items.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Tool ID</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Tool Name</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Responsible Person</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Calibration Required</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Last Calibration</th>
                </tr>
              </thead>
              <tbody>
                {items.map((tool, i) => (
                  <tr key={i} className="table-row">
                    <td className="py-2 px-3 font-mono">{tool.tool_id}</td>
                    <td className="py-2 px-3">{tool.tool_name}</td>
                    <td className="py-2 px-3 text-zinc-400">{tool.responsible_person || '-'}</td>
                    <td className="py-2 px-3"><span className="text-xs px-2 py-1 bg-zinc-800">{tool.calibration_required ? 'Yes' : 'No'}</span></td>
                    <td className="py-2 px-3 font-mono text-xs text-zinc-400">{tool.last_calibration_date?.slice(0, 10) || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={`${t('create')} ${t('tools')}`}>
        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Tool ID" required><TextInput value={form.tool_id} onChange={(v) => setForm({...form, tool_id: v})} required /></FormField>
            <FormField label="Tool Name" required><TextInput value={form.tool_name} onChange={(v) => setForm({...form, tool_name: v})} required /></FormField>
            <FormField label="Description"><TextInput value={form.description} onChange={(v) => setForm({...form, description: v})} /></FormField>
            <FormField label="Responsible Person"><TextInput value={form.responsible_person} onChange={(v) => setForm({...form, responsible_person: v})} /></FormField>
            <FormField label="Calibration Interval (months)"><NumberInput value={form.calibration_interval_months} onChange={(v) => setForm({...form, calibration_interval_months: v})} /></FormField>
            <FormField label="Last Calibration"><TextInput type="date" value={form.last_calibration_date?.slice(0,10)} onChange={(v) => setForm({...form, last_calibration_date: v})} /></FormField>
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
      </Modal>
    </div>
  );
}

export default Tools;

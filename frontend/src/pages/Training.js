import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLists } from '../contexts/ListsContext';
import { useTranslation } from 'react-i18next';
import { Plus, Warning } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, FormActions } from '../components/FormFields';

function Training() {
  const { api } = useAuth();
  const { lists } = useLists();
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/training'); setItems(data); }
    catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const openCreate = () => { setForm({ status: 'Active', training_date: new Date().toISOString().slice(0,10) }); setModalOpen(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try { await api.post('/api/training', form); setModalOpen(false); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Save failed'); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="training-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('training')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{items.length} records</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-training-btn">
          <Plus size={18} weight="bold" /> {t('create')}
        </button>
      </div>

      <div className="card p-6">
        {items.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Employee</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Training</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Training Date</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Expiry Date</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Certificate</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((tr, i) => (
                  <tr key={i} className="table-row">
                    <td className="py-2 px-3 font-mono text-xs">{tr.employee_email}</td>
                    <td className="py-2 px-3">{tr.training_name}</td>
                    <td className="py-2 px-3 font-mono text-xs text-zinc-400">{tr.training_date?.slice(0,10)}</td>
                    <td className="py-2 px-3 font-mono text-xs">{tr.expiry_date?.slice(0,10) || '-'}</td>
                    <td className="py-2 px-3 text-zinc-400 text-xs">{tr.certificate_number || '-'}</td>
                    <td className="py-2 px-3">
                      <span className={`flex items-center gap-1 text-xs px-2 py-1 w-fit ${
                        tr.status === 'Expired' ? 'bg-red-500/20 text-red-400' :
                        tr.status === 'Expiring Soon' ? 'bg-yellow-500/20 text-yellow-400' :
                        'bg-green-500/20 text-green-400'
                      }`}>
                        {tr.status === 'Expired' && <Warning size={12} weight="bold" />}
                        {tr.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={`${t('create')} ${t('training')}`}>
        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Employee Email" required><TextInput type="email" value={form.employee_email} onChange={(v) => setForm({...form, employee_email: v})} required /></FormField>
            <FormField label="Training Name" required><Select value={form.training_name} onChange={(v) => setForm({...form, training_name: v})} options={lists.training_types || []} required /></FormField>
            <FormField label="Training Date" required><TextInput type="date" value={form.training_date} onChange={(v) => setForm({...form, training_date: v})} required /></FormField>
            <FormField label="Expiry Date"><TextInput type="date" value={form.expiry_date} onChange={(v) => setForm({...form, expiry_date: v})} /></FormField>
            <FormField label="Certificate Number"><TextInput value={form.certificate_number} onChange={(v) => setForm({...form, certificate_number: v})} /></FormField>
            <FormField label={t('status')}><Select value={form.status} onChange={(v) => setForm({...form, status: v})} options={['Active', 'Expiring Soon', 'Expired']} /></FormField>
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
      </Modal>
    </div>
  );
}

export default Training;

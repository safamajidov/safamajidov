import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Plus } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, FormActions } from '../components/FormFields';

function Calibration() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/calibration'); setItems(data); }
    catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const openCreate = () => { setForm({ status: 'OK', calibration_date: new Date().toISOString().slice(0,10) }); setModalOpen(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try { await api.post('/api/calibration', form); setModalOpen(false); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Save failed'); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="calibration-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('calibration')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{items.length} records</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-calibration-btn">
          <Plus size={18} weight="bold" /> {t('create')}
        </button>
      </div>

      <div className="card p-6">
        {items.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Equipment ID</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Equipment Name</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Calibration Date</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Next Calibration</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Calibrated By</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((c, i) => (
                  <tr key={i} className="table-row">
                    <td className="py-2 px-3 font-mono">{c.equipment_id}</td>
                    <td className="py-2 px-3">{c.equipment_name}</td>
                    <td className="py-2 px-3 font-mono text-xs text-zinc-400">{c.calibration_date?.slice(0,10)}</td>
                    <td className="py-2 px-3 font-mono text-xs">{c.next_calibration_date?.slice(0,10)}</td>
                    <td className="py-2 px-3 text-zinc-400">{c.calibrated_by || '-'}</td>
                    <td className="py-2 px-3"><span className="text-xs px-2 py-1 bg-green-500/20 text-green-400">{c.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={`${t('create')} ${t('calibration')}`}>
        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Equipment ID" required><TextInput value={form.equipment_id} onChange={(v) => setForm({...form, equipment_id: v})} required /></FormField>
            <FormField label="Equipment Name" required><TextInput value={form.equipment_name} onChange={(v) => setForm({...form, equipment_name: v})} required /></FormField>
            <FormField label="Calibration Date" required><TextInput type="date" value={form.calibration_date} onChange={(v) => setForm({...form, calibration_date: v})} required /></FormField>
            <FormField label="Next Calibration" required><TextInput type="date" value={form.next_calibration_date} onChange={(v) => setForm({...form, next_calibration_date: v})} required /></FormField>
            <FormField label="Calibrated By" required><TextInput value={form.calibrated_by} onChange={(v) => setForm({...form, calibrated_by: v})} required /></FormField>
            <FormField label={t('status')}><Select value={form.status} onChange={(v) => setForm({...form, status: v})} options={['OK', 'DUE SOON', 'OVERDUE']} /></FormField>
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
      </Modal>
    </div>
  );
}

export default Calibration;

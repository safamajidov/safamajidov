import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Plus, Trash, Warning } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, NumberInput, TextArea, FormActions } from '../components/FormFields';

function PATTests() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/pat-tests'); setItems(data); }
    catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const openCreate = () => { setForm({ re_test_interval_months: 12, test_result: 'PASS', test_date: new Date().toISOString().slice(0, 10) }); setModalOpen(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try { await api.post('/api/pat-tests', form); setModalOpen(false); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Save failed'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm(`Delete ${id}?`)) return;
    try { await api.delete(`/api/pat-tests/${id}`); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Delete failed'); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="pat-tests-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('patTests')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{items.length} tests</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-pat-test-btn">
          <Plus size={18} weight="bold" /> {t('create')}
        </button>
      </div>

      <div className="card p-6">
        {items.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('equipmentId')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('equipmentName')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('testDate')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('reTestDueDate')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('testResult')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.equipment_id} className="table-row">
                    <td className="py-2 px-3 font-mono">{p.equipment_id}</td>
                    <td className="py-2 px-3">{p.equipment_name}</td>
                    <td className="py-2 px-3 font-mono text-zinc-400 text-xs">{p.test_date?.slice(0,10)}</td>
                    <td className="py-2 px-3 font-mono text-xs">{p.re_test_due_date?.slice(0,10)}</td>
                    <td className="py-2 px-3"><span className={`text-xs px-2 py-1 ${p.test_result === 'PASS' ? 'bg-green-500/20 text-green-400' : 'bg-red-500/20 text-red-400'}`}>{p.test_result}</span></td>
                    <td className="py-2 px-3">
                      <span className={`flex items-center gap-1 text-xs px-2 py-1 w-fit ${
                        p.status === 'OVERDUE' ? 'bg-red-500/20 text-red-400' :
                        p.status === 'DUE SOON' ? 'bg-yellow-500/20 text-yellow-400' :
                        'bg-green-500/20 text-green-400'
                      }`}>
                        {(p.status === 'OVERDUE' || p.status === 'DUE SOON') && <Warning size={12} weight="bold" />}
                        {p.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <button onClick={() => handleDelete(p.equipment_id)} className="p-1.5 text-zinc-400 hover:text-red-400"><Trash size={16} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={`${t('create')} ${t('patTests')}`}>
        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label={t('equipmentId')} required><TextInput value={form.equipment_id} onChange={(v) => setForm({...form, equipment_id: v})} required /></FormField>
            <FormField label={t('equipmentName')} required><TextInput value={form.equipment_name} onChange={(v) => setForm({...form, equipment_name: v})} required /></FormField>
            <FormField label={t('testDate')} required><TextInput type="date" value={form.test_date} onChange={(v) => setForm({...form, test_date: v})} required /></FormField>
            <FormField label="Re-Test Interval (months)" required><NumberInput value={form.re_test_interval_months} onChange={(v) => setForm({...form, re_test_interval_months: v})} required /></FormField>
            <FormField label="Tester Model"><TextInput value={form.tester_model} onChange={(v) => setForm({...form, tester_model: v})} /></FormField>
            <FormField label="Test Engineer"><TextInput value={form.test_engineer} onChange={(v) => setForm({...form, test_engineer: v})} /></FormField>
            <FormField label={t('testResult')}><Select value={form.test_result} onChange={(v) => setForm({...form, test_result: v})} options={['PASS', 'FAIL']} /></FormField>
            <div className="md:col-span-2"><FormField label="Notes"><TextArea value={form.notes} onChange={(v) => setForm({...form, notes: v})} /></FormField></div>
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
      </Modal>
    </div>
  );
}

export default PATTests;

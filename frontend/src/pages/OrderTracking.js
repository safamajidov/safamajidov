import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash, ArrowRight } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, NumberInput, TextArea, FormActions } from '../components/FormFields';

const STATUSES = ['MSR', 'PR', 'PO', 'Delivered'];

function OrderTracking() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/order-tracking'); setItems(data); }
    catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const openCreate = () => { setForm({ order_status: 'MSR', priority: 'Medium' }); setModalOpen(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try { await api.post('/api/order-tracking', form); setModalOpen(false); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Save failed'); }
    finally { setSaving(false); }
  };

  const advanceStatus = async (msr_number, current) => {
    const idx = STATUSES.indexOf(current);
    if (idx === -1 || idx === STATUSES.length - 1) return;
    const next = STATUSES[idx + 1];
    try { await api.put(`/api/order-tracking/${msr_number}`, { order_status: next }); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Failed'); }
  };

  const handleDelete = async (msr) => {
    if (!window.confirm(`Delete ${msr}?`)) return;
    try { await api.delete(`/api/order-tracking/${msr}`); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Delete failed'); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="order-tracking-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('orderTracking')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{items.length} items</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-order-btn">
          <Plus size={18} weight="bold" /> Create MSR
        </button>
      </div>

      <div className="card p-6">
        {items.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">MSR No</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Title</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Part</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">Qty</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">PR</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">PO</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((o) => (
                  <tr key={o.msr_number} className="table-row">
                    <td className="py-2 px-3 font-mono text-yellow-400">{o.msr_number}</td>
                    <td className="py-2 px-3">{o.msr_title}</td>
                    <td className="py-2 px-3 font-mono text-zinc-400">{o.part_number || '-'}</td>
                    <td className="py-2 px-3 text-right font-mono">{o.quantity}</td>
                    <td className="py-2 px-3 font-mono text-zinc-400 text-xs">{o.pr_number || '-'}</td>
                    <td className="py-2 px-3 font-mono text-zinc-400 text-xs">{o.po_number || '-'}</td>
                    <td className="py-2 px-3">
                      <span className={`text-xs px-2 py-1 ${
                        o.order_status === 'Delivered' ? 'bg-green-500/20 text-green-400' :
                        o.order_status === 'PO' ? 'bg-blue-500/20 text-blue-400' :
                        o.order_status === 'PR' ? 'bg-yellow-500/20 text-yellow-400' :
                        'bg-zinc-800 text-zinc-300'
                      }`}>{o.order_status}</span>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        {o.order_status !== 'Delivered' && (
                          <button onClick={() => advanceStatus(o.msr_number, o.order_status)} className="p-1.5 text-zinc-400 hover:text-yellow-400" title="Advance Status"><ArrowRight size={16} /></button>
                        )}
                        <button onClick={() => handleDelete(o.msr_number)} className="p-1.5 text-zinc-400 hover:text-red-400"><Trash size={16} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title="Create Material Service Request">
        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2"><FormField label="MSR Title" required><TextInput value={form.msr_title} onChange={(v) => setForm({...form, msr_title: v})} required /></FormField></div>
            <FormField label={t('partNumber')}><TextInput value={form.part_number} onChange={(v) => setForm({...form, part_number: v})} /></FormField>
            <FormField label={t('quantity')} required><NumberInput value={form.quantity} onChange={(v) => setForm({...form, quantity: v})} required /></FormField>
            <FormField label={t('priority')}><Select value={form.priority} onChange={(v) => setForm({...form, priority: v})} options={['Critical', 'High', 'Medium', 'Low']} /></FormField>
            <FormField label={t('estimatedCost')}><NumberInput step="0.01" value={form.estimated_cost} onChange={(v) => setForm({...form, estimated_cost: v})} /></FormField>
            <div className="md:col-span-2"><FormField label="Notes"><TextArea value={form.notes} onChange={(v) => setForm({...form, notes: v})} /></FormField></div>
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
      </Modal>
    </div>
  );
}

export default OrderTracking;

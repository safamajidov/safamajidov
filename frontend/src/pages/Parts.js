import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash, Warning } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, NumberInput, Select, FormActions } from '../components/FormFields';
import RelatedItems from '../components/RelatedItems';
import CustomFieldsInputs from '../components/CustomFieldsInputs';

function Parts() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [parts, setParts] = useState([]);
  const [assetOptions, setAssetOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); loadAssets(); }, []);

  const load = async () => {
    try { const { data } = await api.get('/api/parts'); setParts(data); }
    catch (e) { console.error(e); }
    finally { setLoading(false); }
  };

  const loadAssets = async () => {
    try { const { data } = await api.get('/api/assets'); setAssetOptions(data.map((a) => a.asset_id)); }
    catch (e) { /* ignore */ }
  };

  const openCreate = () => { setEditing(null); setForm({ unit_of_measure: 'pcs', on_hand_quantity: 0, minimum_stock: 0, reorder_point: 0 }); setModalOpen(true); };
  const openEdit = (p) => { setEditing(p); setForm({ ...p }); setModalOpen(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const { part_number, ...payload } = form;
        await api.put(`/api/parts/${editing.part_number}`, payload);
      } else {
        await api.post('/api/parts', form);
      }
      setModalOpen(false);
      load();
    } catch (err) { alert(err.response?.data?.detail || 'Save failed'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (pn) => {
    if (!window.confirm(`Delete ${pn}?`)) return;
    try { await api.delete(`/api/parts/${pn}`); load(); }
    catch (err) { alert(err.response?.data?.detail || 'Delete failed'); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="parts-page">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('parts')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{parts.length} items</p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-part-btn">
          <Plus size={18} weight="bold" /> {t('create')}
        </button>
      </div>

      <div className="card p-6">
        {parts.length === 0 ? <p className="text-zinc-500 text-sm">{t('noData')}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('partNumber')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('description')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('stockLocation')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('onHandQuantity')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('minimumStock')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Status</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => {
                  const isLow = p.on_hand_quantity <= p.reorder_point;
                  return (
                    <tr key={p.part_number} className="table-row">
                      <td className="py-2 px-3 font-mono">{p.part_number}</td>
                      <td className="py-2 px-3">{p.description}</td>
                      <td className="py-2 px-3 text-zinc-400">{p.stock_location || '-'}</td>
                      <td className="py-2 px-3 text-right font-mono"><span className={isLow ? 'text-red-400 font-semibold' : ''}>{p.on_hand_quantity}</span></td>
                      <td className="py-2 px-3 text-right font-mono text-zinc-400">{p.minimum_stock}</td>
                      <td className="py-2 px-3">
                        {isLow ? <span className="flex items-center gap-1 text-xs px-2 py-1 bg-red-500/20 text-red-400 w-fit"><Warning size={14} weight="bold" />Low Stock</span> : <span className="text-xs px-2 py-1 bg-green-500/20 text-green-400">OK</span>}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button onClick={() => openEdit(p)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`edit-part-${p.part_number}`}><Pencil size={16} /></button>
                          <button onClick={() => handleDelete(p.part_number)} className="p-1.5 text-zinc-400 hover:text-red-400" data-testid={`delete-part-${p.part_number}`}><Trash size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `${t('edit')}: ${editing.part_number}` : t('create') + ' ' + t('parts')}>
        <form onSubmit={handleSave} data-testid="part-form">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label={t('partNumber')} required><TextInput value={form.part_number} onChange={(v) => setForm({...form, part_number: v})} required disabled={!!editing} /></FormField>
            <FormField label={t('description')} required><TextInput value={form.description} onChange={(v) => setForm({...form, description: v})} required /></FormField>
            <FormField label={t('stockLocation')}><TextInput value={form.stock_location} onChange={(v) => setForm({...form, stock_location: v})} /></FormField>
            <FormField label="Unit of Measure"><TextInput value={form.unit_of_measure} onChange={(v) => setForm({...form, unit_of_measure: v})} /></FormField>
            <FormField label={t('onHandQuantity')} required><NumberInput value={form.on_hand_quantity} onChange={(v) => setForm({...form, on_hand_quantity: v})} required /></FormField>
            <FormField label={t('minimumStock')}><NumberInput value={form.minimum_stock} onChange={(v) => setForm({...form, minimum_stock: v})} /></FormField>
            <FormField label={t('reorderPoint')}><NumberInput value={form.reorder_point} onChange={(v) => setForm({...form, reorder_point: v})} /></FormField>
            <FormField label={t('unitCost')}><NumberInput step="0.01" value={form.unit_cost} onChange={(v) => setForm({...form, unit_cost: v})} /></FormField>
            <FormField label="Parent Asset">
              <Select value={form.parent_asset_id || ''} onChange={async (v) => {
                let upd = { ...form, parent_asset_id: v };
                if (v) {
                  try { const { data } = await api.get(`/api/lookup/asset/${encodeURIComponent(v)}`);
                    if (!upd.area_location_service) upd.area_location_service = data.area_location_service || '';
                    if (!upd.manufacturer) upd.manufacturer = data.manufacturer || '';
                  } catch (e) { /* ignore */ }
                }
                setForm(upd);
              }} options={assetOptions} />
            </FormField>
            <FormField label="Category"><TextInput value={form.category} onChange={(v) => setForm({...form, category: v})} /></FormField>
            <FormField label="Manufacturer"><TextInput value={form.manufacturer} onChange={(v) => setForm({...form, manufacturer: v})} /></FormField>
            <FormField label="Criticality"><TextInput value={form.criticality} onChange={(v) => setForm({...form, criticality: v})} /></FormField>
            <CustomFieldsInputs resourceType="part" form={form} setForm={setForm} />
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
        {editing && (
          <div className="mt-2 pt-4 border-t border-zinc-800">
            <RelatedItems resourceType="part" resourceId={editing.part_number} />
          </div>
        )}
      </Modal>
    </div>
  );
}

export default Parts;

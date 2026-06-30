import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useLists } from '../contexts/ListsContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash, MagnifyingGlass, TreeStructure, ListBullets } from '@phosphor-icons/react';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, TextArea, FormActions } from '../components/FormFields';
import AssetTreeView from '../components/AssetTreeView';
import FileAttachments from '../components/FileAttachments';
import QRCodeButton from '../components/QRCodeButton';
import RelatedItems from '../components/RelatedItems';
import CustomFieldsInputs from '../components/CustomFieldsInputs';
import Pagination from '../components/Pagination';
import { useDebounce } from '../hooks/useDebounce';

function Assets() {
  const { api } = useAuth();
  const { lists } = useLists();
  const { t } = useTranslation();
  const [assets, setAssets] = useState([]);
  const [hierarchy, setHierarchy] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 350);
  const [view, setView] = useState('list');
  const [modalOpen, setModalOpen] = useState(false);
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
      if (debouncedSearch) params.set('q', debouncedSearch);
      const { data } = await api.get(`/api/assets?${params.toString()}`);
      setAssets(data.items || []);
      setTotal(data.total || 0);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, [api, skip, limit, debouncedSearch]);

  const loadTree = useCallback(async () => {
    try {
      const { data } = await api.get('/api/assets/hierarchy');
      setHierarchy(data);
    } catch (e) { /* ignore */ }
  }, [api]);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { loadTree(); }, [loadTree]);
  // Reset to page 1 when search changes
  useEffect(() => { setSkip(0); }, [debouncedSearch]);

  const loadAll = () => { loadList(); loadTree(); };

  const openCreate = () => {
    setEditing(null);
    setForm({ status: 'Active', criticality: 'Medium' });
    setModalOpen(true);
  };

  const openEdit = (asset) => {
    setEditing(asset);
    setForm({ ...asset });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const { asset_id, ...updateData } = form;
        await api.put(`/api/assets/${editing.asset_id}`, updateData);
      } else {
        await api.post('/api/assets', form);
      }
      setModalOpen(false);
      loadAll();
    } catch (err) {
      alert(err.response?.data?.detail || 'Save failed');
    } finally { setSaving(false); }
  };

  const handleDelete = async (assetId) => {
    if (!window.confirm(`Delete asset ${assetId}?`)) return;
    try {
      await api.delete(`/api/assets/${assetId}`);
      loadAll();
    } catch (err) {
      alert(err.response?.data?.detail || 'Delete failed');
    }
  };

  // Server-side filtering now; assets is already the page slice.
  const filtered = assets;

  if (loading && assets.length === 0) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="assets-page">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('assets')}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{total} items{debouncedSearch ? ` (search: "${debouncedSearch}")` : ''}</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex border border-zinc-800">
            <button onClick={() => setView('list')} className={`p-2 ${view === 'list' ? 'bg-yellow-400 text-black' : 'bg-zinc-900 text-zinc-400'}`} data-testid="asset-view-list"><ListBullets size={18} /></button>
            <button onClick={() => setView('tree')} className={`p-2 ${view === 'tree' ? 'bg-yellow-400 text-black' : 'bg-zinc-900 text-zinc-400'}`} data-testid="asset-view-tree"><TreeStructure size={18} /></button>
          </div>
          <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-asset-btn">
            <Plus size={18} weight="bold" /> {t('create')}
          </button>
        </div>
      </div>

      {view === 'list' && (
        <div className="relative">
          <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            placeholder={t('search')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="input-field w-full md:w-96 pl-9"
            data-testid="asset-search-input"
          />
        </div>
      )}

      {view === 'tree' ? (
        <div className="card p-4">
          <AssetTreeView nodes={hierarchy} onSelect={(node) => openEdit(node)} />
        </div>
      ) : (
        <div className="card p-4 md:p-6">
        {filtered.length === 0 ? (
          <p className="text-zinc-500 text-sm">{t('noData')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('assetId')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('description')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('category')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('criticality')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('location')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((a) => (
                  <tr key={a.asset_id} className="table-row">
                    <td className="py-2 px-3 font-mono">{a.asset_id}</td>
                    <td className="py-2 px-3">{a.description}</td>
                    <td className="py-2 px-3 text-zinc-400">{a.category}</td>
                    <td className="py-2 px-3">
                      <span className={`text-xs px-2 py-1 ${
                        a.criticality === 'Critical' ? 'bg-red-500/20 text-red-400' :
                        a.criticality === 'High' ? 'bg-yellow-500/20 text-yellow-400' :
                        'bg-zinc-800 text-zinc-300'
                      }`}>{a.criticality}</span>
                    </td>
                    <td className="py-2 px-3 text-zinc-400">{a.location}</td>
                    <td className="py-2 px-3"><span className="text-xs px-2 py-1 bg-zinc-800 text-zinc-300">{a.status}</span></td>
                    <td className="py-2 px-3 text-right">
                      <div className="flex items-center justify-end gap-1">
                        <QRCodeButton resourceType="asset" resourceId={a.asset_id} label={a.description} />
                        <button onClick={() => openEdit(a)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`edit-asset-${a.asset_id}`}><Pencil size={16} /></button>
                        <button onClick={() => handleDelete(a.asset_id)} className="p-1.5 text-zinc-400 hover:text-red-400" data-testid={`delete-asset-${a.asset_id}`}><Trash size={16} /></button>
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
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `${t('edit')}: ${editing.asset_id}` : t('create') + ' ' + t('assets')} size="lg">
        <form onSubmit={handleSave} data-testid="asset-form">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label={t('assetId')} required>
              <TextInput value={form.asset_id} onChange={(v) => setForm({...form, asset_id: v})} required disabled={!!editing} data-testid="asset-id-input" />
            </FormField>
            <FormField label={t('description')} required>
              <TextInput value={form.description} onChange={(v) => setForm({...form, description: v})} required data-testid="asset-description-input" />
            </FormField>
            <FormField label={t('category')} required>
              <Select value={form.category} onChange={(v) => setForm({...form, category: v})} options={lists.asset_categories || []} required />
            </FormField>
            <FormField label={t('criticality')} required>
              <Select value={form.criticality} onChange={(v) => setForm({...form, criticality: v})} options={lists.criticalities || []} required />
            </FormField>
            <FormField label={t('status')} required>
              <Select value={form.status} onChange={(v) => setForm({...form, status: v})} options={lists.asset_statuses || []} required />
            </FormField>
            <FormField label={t('location')}>
              <TextInput value={form.location} onChange={(v) => setForm({...form, location: v})} />
            </FormField>
            <FormField label={t('manufacturer')}>
              <TextInput value={form.manufacturer} onChange={(v) => setForm({...form, manufacturer: v})} />
            </FormField>
            <FormField label={t('model')}>
              <TextInput value={form.model} onChange={(v) => setForm({...form, model: v})} />
            </FormField>
            <FormField label={t('serialNumber')}>
              <TextInput value={form.serial_number} onChange={(v) => setForm({...form, serial_number: v})} />
            </FormField>
            <FormField label="Discipline">
              <Select value={form.discipline} onChange={(v) => setForm({...form, discipline: v})} options={lists.disciplines || []} />
            </FormField>
            <FormField label="Parent Asset ID">
              <Select value={form.parent_asset_id} onChange={(v) => setForm({...form, parent_asset_id: v})} options={assets.filter(a => a.asset_id !== form.asset_id).map(a => a.asset_id)} />
            </FormField>
            <FormField label={t('projectWbs')}>
              <Select value={form.project_wbs} onChange={(v) => setForm({...form, project_wbs: v})} options={lists.project_wbs_list || []} />
            </FormField>
            <CustomFieldsInputs resourceType="asset" form={form} setForm={setForm} />
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
        {editing && (
          <div className="mt-6 pt-6 border-t border-zinc-800">
            <FileAttachments resourceType="asset" resourceId={editing.asset_id} />
            <RelatedItems resourceType="asset" resourceId={editing.asset_id} />
          </div>
        )}
      </Modal>
    </div>
  );
}

export default Assets;

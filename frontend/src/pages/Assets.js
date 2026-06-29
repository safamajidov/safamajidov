import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash } from '@phosphor-icons/react';

function Assets() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    loadAssets();
  }, []);

  const loadAssets = async () => {
    try {
      const { data } = await api.get('/api/assets');
      setAssets(data);
    } catch (error) {
      console.error('Failed to load assets:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredAssets = assets.filter(asset =>
    asset.asset_id?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    asset.description?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return <div className="text-zinc-400">{t('loading')}</div>;
  }

  return (
    <div className="space-y-6" data-testid="assets-page">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('assets')}</h1>
          <p className="text-sm text-zinc-400 mt-1">{assets.length} {t('assets').toLowerCase()}</p>
        </div>
        <button className="btn-primary flex items-center gap-2" data-testid="create-asset-btn">
          <Plus size={18} weight="bold" />
          {t('create')}
        </button>
      </div>

      {/* Search */}
      <div>
        <input
          type="text"
          placeholder={t('search')}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="input-field w-full md:w-96"
          data-testid="asset-search-input"
        />
      </div>

      {/* Assets Table */}
      <div className="card p-6">
        {filteredAssets.length === 0 ? (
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
                {filteredAssets.map((asset) => (
                  <tr key={asset.asset_id} className="table-row">
                    <td className="py-2 px-3 font-mono">{asset.asset_id}</td>
                    <td className="py-2 px-3">{asset.description}</td>
                    <td className="py-2 px-3">{asset.category}</td>
                    <td className="py-2 px-3">
                      <span className={`text-xs px-2 py-1 ${
                        asset.criticality === 'Critical' ? 'bg-red-500/20 text-red-400' :
                        asset.criticality === 'High' ? 'bg-yellow-500/20 text-yellow-400' :
                        'bg-zinc-800 text-zinc-300'
                      }`}>
                        {asset.criticality}
                      </span>
                    </td>
                    <td className="py-2 px-3">{asset.location}</td>
                    <td className="py-2 px-3">
                      <span className="text-xs px-2 py-1 bg-zinc-800 text-zinc-300">
                        {asset.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right">
                      <div className="flex items-center justify-end gap-2">
                        <button className="p-1.5 text-zinc-400 hover:text-yellow-400 transition-colors" data-testid={`edit-asset-${asset.asset_id}`}>
                          <Pencil size={16} />
                        </button>
                        <button className="p-1.5 text-zinc-400 hover:text-red-400 transition-colors" data-testid={`delete-asset-${asset.asset_id}`}>
                          <Trash size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default Assets;

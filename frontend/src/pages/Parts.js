import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Warning } from '@phosphor-icons/react';

function Parts() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadParts();
  }, []);

  const loadParts = async () => {
    try {
      const { data } = await api.get('/api/parts');
      setParts(data);
    } catch (error) {
      console.error('Failed to load parts:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="text-zinc-400">{t('loading')}</div>;
  }

  return (
    <div className="space-y-6" data-testid="parts-page">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t('parts')}</h1>
          <p className="text-sm text-zinc-400 mt-1">{parts.length} {t('parts').toLowerCase()}</p>
        </div>
        <button className="btn-primary flex items-center gap-2" data-testid="create-part-btn">
          <Plus size={18} weight="bold" />
          {t('create')}
        </button>
      </div>

      {/* Parts Table */}
      <div className="card p-6">
        {parts.length === 0 ? (
          <p className="text-zinc-500 text-sm">{t('noData')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800 text-zinc-400">
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('partNumber')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('description')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('stockLocation')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs font-mono">{t('onHandQuantity')}</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs font-mono">{t('minimumStock')}</th>
                  <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Status</th>
                  <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((part) => {
                  const isLowStock = part.on_hand_quantity <= part.reorder_point;
                  return (
                    <tr key={part.part_number} className="table-row">
                      <td className="py-2 px-3 font-mono">{part.part_number}</td>
                      <td className="py-2 px-3">{part.description}</td>
                      <td className="py-2 px-3 text-zinc-400">{part.stock_location || '-'}</td>
                      <td className="py-2 px-3 text-right font-mono">
                        <span className={isLowStock ? 'text-red-400 font-semibold' : ''}>
                          {part.on_hand_quantity}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-zinc-400">{part.minimum_stock}</td>
                      <td className="py-2 px-3">
                        {isLowStock ? (
                          <span className="flex items-center gap-1 text-xs px-2 py-1 bg-red-500/20 text-red-400 w-fit">
                            <Warning size={14} weight="bold" />
                            Low Stock
                          </span>
                        ) : (
                          <span className="text-xs px-2 py-1 bg-green-500/20 text-green-400">
                            OK
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button className="p-1.5 text-zinc-400 hover:text-yellow-400 transition-colors" data-testid={`edit-part-${part.part_number}`}>
                          <Pencil size={16} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default Parts;

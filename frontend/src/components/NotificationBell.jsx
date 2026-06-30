/**
 * Top-bar notification bell — counts critical/warning expiry items across PAT, Training, Tools.
 * Polls /api/expiry/upcoming every 60s. Dropdown lists items with deep-links to the module page.
 */
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, Lightning, GraduationCap, Toolbox } from '@phosphor-icons/react';
import { useAuth } from '../contexts/AuthContext';

const ICONS = { pat_test: Lightning, training: GraduationCap, tool_calibration: Toolbox };
const SEVERITY_COLOR = {
  critical: 'text-red-400 border-red-500/40',
  warning: 'text-yellow-400 border-yellow-500/40',
  notice: 'text-blue-400 border-blue-500/40',
  ok: 'text-zinc-400 border-zinc-700',
};

export default function NotificationBell() {
  const { api } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ expired: 0, expiring_soon: 0, critical: 0, warning: 0 });
  const ref = useRef(null);

  const fetchData = useCallback(async () => {
    try {
      const { data } = await api.get('/api/expiry/upcoming?days=60');
      setItems((data.items || []).filter((i) => i.expiry_status !== 'Valid'));
      setCounts(data.counts || {});
    } catch { /* silent */ }
  }, [api]);

  useEffect(() => {
    fetchData();
    const t = setInterval(fetchData, 60000);
    return () => clearInterval(t);
  }, [fetchData]);

  // close on outside click
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const total = (counts.expired || 0) + (counts.expiring_soon || 0);
  const critical = (counts.expired || 0) + (counts.critical || 0);

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen(!open)}
        className="relative p-2 text-zinc-400 hover:text-yellow-400 transition-colors"
        data-testid="notification-bell-btn"
        aria-label="Notifications"
      >
        <Bell size={20} weight={total > 0 ? 'fill' : 'regular'} />
        {total > 0 && (
          <span
            data-testid="notification-bell-count"
            className={`absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 text-[10px] font-bold flex items-center justify-center rounded-full ${critical > 0 ? 'bg-red-500 text-white' : 'bg-yellow-400 text-black'}`}
          >
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>

      {open && (
        <div
          data-testid="notification-bell-dropdown"
          className="absolute right-0 mt-2 w-[380px] bg-zinc-950 border border-zinc-800 shadow-xl z-50 max-h-[520px] flex flex-col"
        >
          <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold tracking-tight">Due & Expiring</h3>
              <p className="text-[10px] text-zinc-500 mt-0.5 font-mono">
                {counts.expired || 0} expired · {counts.expiring_soon || 0} expiring
              </p>
            </div>
            <button
              onClick={() => { setOpen(false); navigate('/due-expiring'); }}
              className="text-xs text-yellow-400 hover:underline"
              data-testid="notification-bell-view-all"
            >
              View all →
            </button>
          </div>

          <div className="overflow-y-auto flex-1">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-xs text-zinc-500">All caught up — no upcoming expiries.</p>
            ) : items.slice(0, 12).map((it, idx) => {
              const Icon = ICONS[it.type] || Bell;
              const cls = SEVERITY_COLOR[it.severity] || SEVERITY_COLOR.ok;
              return (
                <button
                  key={`${it.type}-${it.id}-${idx}`}
                  onClick={() => { setOpen(false); navigate(it.link || '/due-expiring'); }}
                  className={`w-full text-left px-4 py-3 border-b border-zinc-900 hover:bg-zinc-900 flex items-start gap-3 ${cls}`}
                  data-testid={`notification-item-${it.type}-${it.id}`}
                >
                  <Icon size={18} weight="fill" className="mt-0.5 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-zinc-200 truncate" title={it.title}>{it.title}</p>
                    <p className="text-[10px] text-zinc-500 font-mono mt-0.5">
                      {it.days_left < 0
                        ? <span className="text-red-400">EXPIRED {Math.abs(it.days_left)}d ago</span>
                        : <span>Due in {it.days_left}d · {String(it.due_date).slice(0, 10)}</span>}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {items.length > 12 && (
            <div className="px-4 py-2 border-t border-zinc-800 text-center">
              <button onClick={() => { setOpen(false); navigate('/due-expiring'); }} className="text-xs text-yellow-400 hover:underline">
                +{items.length - 12} more →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

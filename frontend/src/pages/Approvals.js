import React, { useState, useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';
import { CheckSquare, X, ClockCounterClockwise } from '@phosphor-icons/react';
import Modal from '../components/Modal';

function Approvals() {
  const { api } = useAuth();
  const { t } = useTranslation();
  const [pending, setPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionTarget, setActionTarget] = useState(null);
  const [comments, setComments] = useState('');
  const [processing, setProcessing] = useState(false);

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/approvals/pending'); setPending(data); }
    catch (e) { console.error(e); } finally { setLoading(false); }
  };

  const submitDecision = async (decision) => {
    if (!actionTarget) return;
    setProcessing(true);
    try {
      // Find approval ID via resource
      const list = await api.get(`/api/approvals/by-resource/${actionTarget.resource_type}/${actionTarget.resource_id}`);
      const approval = list.data.find(a => a.status === 'Pending');
      if (!approval) {
        alert('Approval not found or already completed');
        setActionTarget(null);
        load();
        return;
      }
      // Get approval _id - we need to query approval by hashing pending list
      const fullData = await api.get('/api/approvals/pending');
      const fullPending = fullData.data.find(a => 
        a.resource_id === actionTarget.resource_id && a.resource_type === actionTarget.resource_type
      );
      if (!fullPending) { alert('Approval not found'); return; }
      
      // Get _id by looking at approvals collection - use endpoint that includes _id
      // Workaround: list approvals via direct query - need approval _id
      // Backend approval response doesn't include _id; use date+resource as unique
      // Fallback: action by resource - we need new endpoint OR include _id in pending response
      
      // For now, attempt to find approval _id by combining resource info into an action endpoint
      await api.post(`/api/approvals/action-by-resource`, {
        resource_type: actionTarget.resource_type,
        resource_id: actionTarget.resource_id,
        decision,
        comments
      });
      
      setActionTarget(null);
      setComments('');
      load();
    } catch (err) {
      alert(err.response?.data?.detail || 'Action failed');
    } finally { setProcessing(false); }
  };

  if (loading) return <div className="text-zinc-400">{t('loading')}</div>;

  return (
    <div className="space-y-6" data-testid="approvals-page">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Pending Approvals</h1>
        <p className="text-sm text-zinc-400 mt-1 font-mono">{pending.length} awaiting your decision</p>
      </div>

      {pending.length === 0 ? (
        <div className="card p-12 text-center">
          <CheckSquare size={48} className="mx-auto text-zinc-600 mb-3" />
          <p className="text-zinc-500">No pending approvals</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {pending.map((a) => (
            <div key={`${a.resource_type}-${a.resource_id}`} className="card p-5" data-testid={`approval-card-${a.resource_id}`}>
              <div className="flex items-start justify-between mb-3">
                <div>
                  <span className="text-xs uppercase tracking-wider text-zinc-500">{a.resource_type.replace('_', ' ')}</span>
                  <p className="font-mono text-lg text-yellow-400 mt-1">{a.resource_id}</p>
                </div>
                <span className="text-xs px-2 py-1 bg-yellow-500/20 text-yellow-400 flex items-center gap-1">
                  <ClockCounterClockwise size={12} /> Pending
                </span>
              </div>
              <div className="space-y-2 mb-4 text-xs">
                <p><span className="text-zinc-500 uppercase">Requested by:</span> <span className="font-mono">{a.requested_by}</span></p>
                <p><span className="text-zinc-500 uppercase">Approvers:</span> {a.approvers.length}</p>
                <p><span className="text-zinc-500 uppercase">Decisions so far:</span> {a.approvals?.length || 0} / {a.approvers.length}</p>
                {a.notes && <p className="text-zinc-400 italic">&ldquo;{a.notes}&rdquo;</p>}
              </div>
              <div className="flex items-center gap-2 pt-3 border-t border-zinc-800">
                <button onClick={() => setActionTarget({ ...a, _decision: 'approve' })} className="flex-1 bg-green-500/20 text-green-400 hover:bg-green-500/30 py-2 text-sm font-semibold flex items-center justify-center gap-1" data-testid={`approve-${a.resource_id}`}>
                  <CheckSquare size={16} /> Approve
                </button>
                <button onClick={() => setActionTarget({ ...a, _decision: 'reject' })} className="flex-1 bg-red-500/20 text-red-400 hover:bg-red-500/30 py-2 text-sm font-semibold flex items-center justify-center gap-1" data-testid={`reject-${a.resource_id}`}>
                  <X size={16} /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={!!actionTarget} onClose={() => setActionTarget(null)} title={`${actionTarget?._decision === 'approve' ? 'Approve' : 'Reject'} ${actionTarget?.resource_id || ''}`}>
        <div className="space-y-4">
          <p className="text-sm text-zinc-400">
            {actionTarget?._decision === 'approve'
              ? 'Once all approvers approve, this work order will be officially closed.'
              : 'Rejecting will send the work order back to In Progress status.'}
          </p>
          <div>
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Comments (optional)</label>
            <textarea value={comments} onChange={(e) => setComments(e.target.value)} rows={3} className="input-field w-full" placeholder="Add your decision rationale..." data-testid="approval-comments" />
          </div>
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-800">
            <button onClick={() => setActionTarget(null)} className="btn-secondary">Cancel</button>
            <button onClick={() => submitDecision(actionTarget._decision)} disabled={processing} className={`px-4 py-2 font-semibold ${actionTarget?._decision === 'approve' ? 'bg-green-500 text-black' : 'bg-red-500 text-white'}`} data-testid="submit-decision-btn">
              {processing ? 'Processing...' : actionTarget?._decision === 'approve' ? 'Confirm Approve' : 'Confirm Reject'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default Approvals;

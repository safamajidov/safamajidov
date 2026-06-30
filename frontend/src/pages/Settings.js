import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useBranding } from '../contexts/BrandingContext';
import { useLists } from '../contexts/ListsContext';
import { useTranslation } from 'react-i18next';
import { Plus, Pencil, Trash, Users as UsersIcon, ShieldCheck, ListChecks, ClockCounterClockwise, X, Check, Database, Download, Upload, Palette, ListNumbers, FileXls, ArrowUp, ArrowDown, EyeSlash, Eye, Wrench } from '@phosphor-icons/react';
import { toast } from 'sonner';
import Modal from '../components/Modal';
import { FormField, TextInput, Select, FormActions } from '../components/FormFields';
import { useCustomFields } from '../contexts/CustomFieldsContext';
import { useMenu } from '../contexts/MenuContext';

const TABS = [
  { id: 'users', label: 'users', icon: UsersIcon },
  { id: 'roles', label: 'permissions', icon: ShieldCheck },
  { id: 'lists', label: 'lists', icon: ListChecks },
  { id: 'custom-fields', label: 'customFields', icon: Wrench },
  { id: 'branding', label: 'branding', icon: Palette },
  { id: 'menu', label: 'menuOrder', icon: ListNumbers },
  { id: 'import', label: 'excelImport', icon: FileXls },
  { id: 'audit', label: 'auditLog', icon: ClockCounterClockwise },
  { id: 'backup', label: 'backup', icon: Database }
];

function UsersTab() {
  const { api, user: currentUser } = useAuth();
  const { lists } = useLists();
  const { t } = useTranslation();
  const [users, setUsers] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [{ data: us }, { data: emps }] = await Promise.all([
        api.get('/api/users'),
        api.get('/api/users/employees-for-linking'),
      ]);
      setUsers(us);
      setEmployees(emps);
    } catch (e) { console.error(e); }
  }, [api]);
  useEffect(() => { load(); }, [load]);

  const openCreate = () => { setEditing(null); setForm({ role: 'Technician', status: 'Active', employee_id: '' }); setModalOpen(true); };
  const openEdit = (u) => { setEditing(u); setForm({ ...u, password: '', employee_id: u.employee_id || '' }); setModalOpen(true); };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        const { _id, email, password, ...rest } = form;
        const payload = { ...rest };
        if (password && password.length > 0) payload.password = password;
        await api.put(`/api/users/${editing._id}`, payload);
      } else {
        await api.post('/api/users', form);
      }
      setModalOpen(false); load();
    } catch (err) { alert(err.response?.data?.detail || 'Save failed'); }
    finally { setSaving(false); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete user?')) return;
    try { await api.delete(`/api/users/${id}`); toast.success('Deleted'); load(); }
    catch (err) { toast.error(err.response?.data?.detail || 'Delete failed'); }
  };

  const transferSuperAdmin = async (targetUser) => {
    if (!window.confirm(`Transfer the Super-Admin role to ${targetUser.email}? You will lose Settings access.`)) return;
    try {
      await api.post('/api/users/transfer-super-admin', { target_user_id: targetUser._id });
      toast.success(`Super-Admin transferred to ${targetUser.email}. Reloading…`);
      setTimeout(() => window.location.reload(), 800);
    } catch (e) { toast.error(e.response?.data?.detail || 'Transfer failed'); }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <div>
          <p className="text-sm text-zinc-400 font-mono">{users.length} users</p>
          <p className="text-[10px] text-zinc-500 mt-1">Super-Admin is the only role that can access this page. Currently: <span className="text-yellow-400">{users.find((u) => u.is_super_admin)?.email || '—'}</span></p>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-user-btn">
          <Plus size={18} weight="bold" /> Add User
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-800 text-zinc-400">
              <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('email')}</th>
              <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Linked Employee</th>
              <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('role')}</th>
              <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('status')}</th>
              <th className="text-right py-3 px-3 font-semibold uppercase tracking-wider text-xs">{t('actions')}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u._id} className="table-row" data-testid={`user-row-${u.email}`}>
                <td className="py-2 px-3 font-mono text-xs">
                  {u.email}
                  {u.is_super_admin && <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-yellow-400/20 text-yellow-300 font-bold uppercase tracking-wider">Super-Admin</span>}
                </td>
                <td className="py-2 px-3 text-zinc-400 text-xs">
                  {u.employee ? (
                    <span className="font-mono"><span className="text-yellow-400">{u.employee.employee_id}</span> — {u.employee.first_name} {u.employee.last_name}</span>
                  ) : <span className="text-zinc-600">Not linked</span>}
                </td>
                <td className="py-2 px-3"><span className="text-xs px-2 py-1 bg-yellow-500/10 text-yellow-400">{u.role}</span></td>
                <td className="py-2 px-3"><span className="text-xs px-2 py-1 bg-zinc-800">{u.status}</span></td>
                <td className="py-2 px-3 text-right">
                  <div className="flex items-center justify-end gap-1">
                    {currentUser?.is_super_admin && !u.is_super_admin && u.status !== 'Deactivated' && (
                      <button onClick={() => transferSuperAdmin(u)} className="text-[10px] px-2 py-1 text-purple-400 hover:bg-purple-500/10 border border-purple-500/40" data-testid={`transfer-${u.email}`} title="Transfer Super-Admin role">→ Super-Admin</button>
                    )}
                    <button onClick={() => openEdit(u)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`edit-${u.email}`}><Pencil size={16} /></button>
                    <button onClick={() => handleDelete(u._id)} className="p-1.5 text-zinc-400 hover:text-red-400" data-testid={`delete-${u.email}`}><Trash size={16} /></button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit User: ${editing.email}` : 'Add User'}>
        <form onSubmit={handleSave}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label={t('email')} required><TextInput type="email" value={form.email} onChange={(v) => setForm({...form, email: v})} required disabled={!!editing} /></FormField>
            <FormField label={t('password')} required={!editing}><TextInput type="password" value={form.password} onChange={(v) => setForm({...form, password: v})} required={!editing} placeholder={editing ? 'Leave empty to keep current' : ''} /></FormField>
            <FormField label={t('firstName')} required><TextInput value={form.first_name} onChange={(v) => setForm({...form, first_name: v})} required /></FormField>
            <FormField label={t('lastName')} required><TextInput value={form.last_name} onChange={(v) => setForm({...form, last_name: v})} required /></FormField>
            <FormField label="Linked Employee" required>
              <select value={form.employee_id || ''} onChange={(e) => setForm({...form, employee_id: e.target.value})} className="input-field w-full" data-testid="user-employee-select" required>
                <option value="">— Pick the Employee record this user represents —</option>
                {employees.map((e) => (
                  <option key={e.employee_id} value={e.employee_id} disabled={e.already_linked && e.employee_id !== form.employee_id}>
                    {e.employee_id} — {e.first_name} {e.last_name} {e.email ? `(${e.email})` : ''}{e.already_linked && e.employee_id !== form.employee_id ? ' [LINKED]' : ''}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t('role')} required><Select value={form.role} onChange={(v) => setForm({...form, role: v})} options={(lists?.roles?.length ? lists.roles : ['Admin', 'Management', 'Planner', 'Supervisor', 'Technician', 'Storekeeper', 'HR-Training', 'Viewer'])} required /></FormField>
            <FormField label={t('department')}><Select value={form.department} onChange={(v) => setForm({...form, department: v})} options={lists?.departments || []} /></FormField>
            <FormField label={t('jobTitle')}><TextInput value={form.job_title} onChange={(v) => setForm({...form, job_title: v})} /></FormField>
            <FormField label={t('status')}><Select value={form.status} onChange={(v) => setForm({...form, status: v})} options={['Active', 'Inactive']} /></FormField>
          </div>
          <FormActions onCancel={() => setModalOpen(false)} loading={saving} />
        </form>
      </Modal>
    </div>
  );
}

function PermissionsTab() {
  const { api } = useAuth();
  const [perms, setPerms] = useState([]);

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/users/permissions/all'); setPerms(data); } catch (e) { console.error(e); }
  };

  const toggle = async (role, module, perm) => {
    const entry = perms.find(p => p.role === role && p.module === module);
    if (!entry) return;
    const newPerms = { ...entry.permissions, [perm]: !entry.permissions[perm] };
    try {
      await api.put('/api/users/permissions', { role, module, permissions: newPerms });
      load();
    } catch (err) { alert('Failed'); }
  };

  const roles = [...new Set(perms.map(p => p.role))].sort();
  const modules = [...new Set(perms.map(p => p.module))].sort();
  const permKeys = ['read', 'create', 'edit', 'delete', 'approve', 'close', 'export'];

  return (
    <div>
      <p className="text-sm text-zinc-400 mb-4">Click cells to toggle permissions. Admins can modify all role permissions.</p>
      {roles.map((role) => (
        <div key={role} className="mb-6">
          <h3 className="text-sm font-semibold uppercase tracking-wider text-yellow-400 mb-2">{role}</h3>
          <div className="overflow-x-auto border border-zinc-800">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-zinc-900">
                  <th className="text-left py-2 px-3 font-semibold uppercase tracking-wider">{`Module`}</th>
                  {permKeys.map(p => <th key={p} className="text-center py-2 px-3 font-semibold uppercase tracking-wider">{p}</th>)}
                </tr>
              </thead>
              <tbody>
                {modules.map((mod) => {
                  const entry = perms.find(p => p.role === role && p.module === mod);
                  if (!entry) return null;
                  return (
                    <tr key={mod} className="border-t border-zinc-800 hover:bg-zinc-900">
                      <td className="py-2 px-3 font-mono">{mod}</td>
                      {permKeys.map(p => (
                        <td key={p} className="text-center py-2 px-3">
                          <button onClick={() => toggle(role, mod, p)} className={`w-6 h-6 inline-flex items-center justify-center ${entry.permissions[p] ? 'bg-green-500/20 text-green-400' : 'bg-zinc-800 text-zinc-600'}`}>
                            {entry.permissions[p] ? <Check size={14} weight="bold" /> : <X size={14} />}
                          </button>
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}

function ListsTab() {
  const { api } = useAuth();
  const { refresh } = useLists();
  const [lists, setLists] = useState([]);
  const [selected, setSelected] = useState(null);
  const [newValue, setNewValue] = useState('');
  const [newListId, setNewListId] = useState('');

  useEffect(() => { load(); }, []);
  const load = async () => {
    try { const { data } = await api.get('/api/lists'); setLists(data); }
    catch (e) { console.error(e); }
  };

  const addValue = async () => {
    if (!newValue.trim() || !selected) return;
    try { await api.post(`/api/lists/${selected}/add`, { value: newValue.trim() }); setNewValue(''); load(); refresh(); }
    catch (err) { alert('Failed'); }
  };

  const removeValue = async (val) => {
    if (!window.confirm(`Remove "${val}"?`)) return;
    try { await api.delete(`/api/lists/${selected}/value?value=${encodeURIComponent(val)}`); load(); refresh(); }
    catch (err) { alert('Failed'); }
  };

  const createList = async () => {
    if (!newListId.trim()) return;
    try { await api.post('/api/lists', { list_id: newListId.trim(), values: [] }); setNewListId(''); load(); refresh(); }
    catch (err) { alert(err.response?.data?.detail || 'Failed'); }
  };

  const currentList = lists.find(l => l.list_id === selected);

  return (
    <div>
      <div className="flex items-center gap-2 mb-4">
        <input type="text" value={newListId} onChange={(e) => setNewListId(e.target.value)} placeholder="new_list_id" className="input-field" data-testid="new-list-input" />
        <button onClick={createList} className="btn-secondary" data-testid="create-list-btn">Create List</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="card p-4">
          <h3 className="text-xs uppercase tracking-wider text-zinc-400 mb-3">Lists ({lists.length})</h3>
          <div className="space-y-1 max-h-96 overflow-y-auto">
            {lists.map((l) => (
              <button key={l.list_id} onClick={() => setSelected(l.list_id)} className={`w-full text-left px-3 py-2 text-sm transition-colors ${selected === l.list_id ? 'bg-yellow-400 text-black font-semibold' : 'hover:bg-zinc-800'}`} data-testid={`select-list-${l.list_id}`}>
                <span className="font-mono text-xs">{l.list_id}</span>
                <span className="ml-2 text-xs opacity-60">({l.values?.length || 0})</span>
              </button>
            ))}
          </div>
        </div>

        <div className="card p-4 md:col-span-2">
          {selected ? (
            <>
              <h3 className="text-xs uppercase tracking-wider text-zinc-400 mb-3">Values: <span className="font-mono text-yellow-400">{selected}</span></h3>
              <div className="flex items-center gap-2 mb-4">
                <input type="text" value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder="Add new value..." className="input-field flex-1" onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addValue())} data-testid="list-value-input" />
                <button onClick={addValue} className="btn-primary" data-testid="add-list-value-btn">Add</button>
              </div>
              <div className="flex flex-wrap gap-2">
                {(currentList?.values || []).map((v) => (
                  <span key={v} className="flex items-center gap-2 px-3 py-1.5 bg-zinc-800 text-sm">
                    {v}
                    <button onClick={() => removeValue(v)} className="text-zinc-500 hover:text-red-400">
                      <X size={14} />
                    </button>
                  </span>
                ))}
              </div>
            </>
          ) : (
            <p className="text-zinc-500 text-sm">Select a list to edit values</p>
          )}
        </div>
      </div>
    </div>
  );
}

function AuditTab() {
  const { api } = useAuth();
  const [logs, setLogs] = useState([]);
  const [filter, setFilter] = useState('');

  useEffect(() => { load(); }, [filter]);
  const load = async () => {
    try {
      const url = filter ? `/api/audit-log?resource_type=${filter}&limit=200` : '/api/audit-log?limit=200';
      const { data } = await api.get(url);
      setLogs(data);
    } catch (e) { console.error(e); }
  };

  const resourceTypes = ['', 'user', 'asset', 'work_order', 'part', 'employee', 'project', 'order', 'pat_test', 'list', 'role_permission'];

  return (
    <div>
      <div className="flex items-center gap-2 mb-4 flex-wrap">
        {resourceTypes.map((rt) => (
          <button key={rt || 'all'} onClick={() => setFilter(rt)} className={`px-3 py-1.5 text-xs uppercase tracking-wider transition-colors ${filter === rt ? 'bg-yellow-400 text-black font-semibold' : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'}`}>
            {rt || 'All'}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-zinc-800 text-zinc-400">
              <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Timestamp</th>
              <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">User</th>
              <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Action</th>
              <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Resource Type</th>
              <th className="text-left py-3 px-3 font-semibold uppercase tracking-wider text-xs">Resource ID</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 ? (
              <tr><td colSpan="5" className="py-6 text-center text-zinc-500">No audit entries</td></tr>
            ) : logs.map((l, i) => (
              <tr key={i} className="table-row">
                <td className="py-2 px-3 font-mono text-xs text-zinc-400">{l.timestamp?.slice(0, 19)}</td>
                <td className="py-2 px-3 font-mono text-xs">{l.user_email}</td>
                <td className="py-2 px-3">
                  <span className={`text-xs px-2 py-1 ${
                    l.action === 'CREATE' ? 'bg-green-500/20 text-green-400' :
                    l.action === 'UPDATE' ? 'bg-blue-500/20 text-blue-400' :
                    l.action === 'DELETE' ? 'bg-red-500/20 text-red-400' :
                    'bg-zinc-800 text-zinc-300'
                  }`}>{l.action}</span>
                </td>
                <td className="py-2 px-3 text-zinc-400">{l.resource_type}</td>
                <td className="py-2 px-3 font-mono text-xs">{l.resource_id}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BackupTab() {
  const { api } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importMode, setImportMode] = useState('merge');
  const [importResult, setImportResult] = useState(null);

  const handleExport = async () => {
    setExporting(true);
    try {
      const response = await api.get('/api/backup/export', { responseType: 'blob' });
      const url = window.URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      link.setAttribute('download', `cmms_backup_${ts}.zip`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert(err.response?.data?.detail || 'Export failed (Admin role required)');
    } finally { setExporting(false); }
  };

  const handleImport = async () => {
    if (!importFile) {
      alert('Select a backup file first');
      return;
    }
    if (importMode === 'replace' && !window.confirm('REPLACE MODE will DROP all existing data before import. Are you absolutely sure?')) {
      return;
    }
    setImporting(true);
    setImportResult(null);
    try {
      const formData = new FormData();
      formData.append('file', importFile);
      const { data } = await api.post(`/api/backup/import?mode=${importMode}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      setImportResult(data);
    } catch (err) {
      alert(err.response?.data?.detail || 'Import failed');
    } finally { setImporting(false); }
  };

  return (
    <div className="space-y-6" data-testid="backup-tab">
      <div>
        <h3 className="text-sm font-semibold uppercase tracking-wider text-yellow-400 mb-2">Full Database Backup</h3>
        <p className="text-xs text-zinc-500 mb-4">Export all collections (users, work orders, assets, parts, audit log, etc.) as a single ZIP archive.</p>
        <button onClick={handleExport} disabled={exporting} className="btn-primary flex items-center gap-2" data-testid="export-db-btn">
          <Download size={16} /> {exporting ? 'Exporting...' : 'Export Full Database'}
        </button>
      </div>

      <div className="pt-6 border-t border-zinc-800">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-yellow-400 mb-2">Restore from Backup</h3>
        <p className="text-xs text-zinc-500 mb-4">Upload a ZIP backup file to restore data. <span className="text-red-400">Replace mode is destructive.</span></p>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Backup File</label>
            <input type="file" accept=".zip" onChange={(e) => setImportFile(e.target.files?.[0])} className="input-field w-full" data-testid="backup-file-input" />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Import Mode</label>
            <select value={importMode} onChange={(e) => setImportMode(e.target.value)} className="input-field w-full">
              <option value="merge">Merge (upsert by natural key)</option>
              <option value="replace">Replace (DROP collections first - DESTRUCTIVE)</option>
            </select>
          </div>
        </div>
        
        <button onClick={handleImport} disabled={importing || !importFile} className="btn-secondary mt-4 flex items-center gap-2" data-testid="import-db-btn">
          <Upload size={16} /> {importing ? 'Importing...' : 'Import Backup'}
        </button>

        {importResult && (
          <div className="mt-4 p-4 bg-green-500/10 border border-green-500 text-green-300 text-sm">
            <p className="font-semibold mb-2">Import completed ({importResult.summary?.mode})</p>
            <pre className="text-xs font-mono overflow-x-auto">{JSON.stringify(importResult.summary?.collections, null, 2)}</pre>
          </div>
        )}
      </div>
    </div>
  );
}

const RESOURCE_TYPES = [
  { id: 'asset', label: 'Asset' },
  { id: 'work_order', label: 'Work Order' },
  { id: 'part', label: 'Part' },
  { id: 'employee', label: 'Employee' },
  { id: 'project', label: 'Project Info' },
  { id: 'tool', label: 'Tool' },
  { id: 'pat_test', label: 'PAT Test' },
  { id: 'training', label: 'Training' },
  { id: 'order_tracking', label: 'Order Tracking' }
];

const FIELD_TYPES = ['text', 'number', 'date', 'select', 'textarea', 'checkbox', 'url'];

function CustomFieldsTab() {
  const { api } = useAuth();
  const { reload: reloadGlobal } = useCustomFields('');
  const [resource, setResource] = useState('asset');
  const [fields, setFields] = useState([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({ field_type: 'text', required: false, visible_in_list: false, order: 100 });

  const load = useCallback(async () => {
    try {
      const { data } = await api.get(`/api/custom-fields/${resource}`);
      setFields(data || []);
    } catch (e) { toast.error('Failed to load fields'); }
  }, [api, resource]);

  useEffect(() => { load(); }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm({ field_type: 'text', required: false, visible_in_list: false, order: (fields.length + 1) * 10 });
    setModalOpen(true);
  };

  const openEdit = (f) => {
    setEditing(f);
    setForm({ ...f, options: (f.options || []).join('\n') });
    setModalOpen(true);
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      const payload = { ...form };
      if (typeof payload.options === 'string') {
        payload.options = payload.options.split('\n').map((o) => o.trim()).filter(Boolean);
      }
      if (editing) {
        const { field_name, ...rest } = payload;
        await api.put(`/api/custom-fields/${resource}/${editing.field_name}`, rest);
        toast.success('Field updated');
      } else {
        await api.post(`/api/custom-fields/${resource}`, payload);
        toast.success('Field created');
      }
      setModalOpen(false);
      load();
      reloadGlobal();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Save failed');
    }
  };

  const del = async (field_name) => {
    if (!window.confirm(`Delete custom field "${field_name}"? Existing data is kept but no longer shown.`)) return;
    try {
      await api.delete(`/api/custom-fields/${resource}/${field_name}`);
      toast.success('Field deleted');
      load();
      reloadGlobal();
    } catch (err) { toast.error('Delete failed'); }
  };

  const move = async (idx, dir) => {
    const next = [...fields];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    setFields(next);
    try {
      await api.post(`/api/custom-fields/${resource}/reorder`, { field_names: next.map((f) => f.field_name) });
      reloadGlobal();
    } catch (err) { toast.error('Reorder failed'); load(); }
  };

  return (
    <div className="space-y-4" data-testid="custom-fields-tab">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <label className="text-xs uppercase tracking-wider text-zinc-400">Module:</label>
          <select value={resource} onChange={(e) => setResource(e.target.value)} className="input-field" data-testid="cf-resource-select">
            {RESOURCE_TYPES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </div>
        <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="cf-add-btn">
          <Plus size={16} weight="bold" /> Add Field
        </button>
      </div>

      {fields.length === 0 ? (
        <p className="text-zinc-500 text-sm p-6 text-center border border-dashed border-zinc-800">
          No custom fields for {RESOURCE_TYPES.find((r) => r.id === resource)?.label}. Click &quot;Add Field&quot; to create one.
        </p>
      ) : (
        <div className="border border-zinc-800">
          {fields.map((f, idx) => (
            <div key={f.field_name} className="flex items-center justify-between p-3 border-b border-zinc-800 hover:bg-zinc-900" data-testid={`cf-row-${f.field_name}`}>
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xs text-zinc-600 font-mono w-6">{idx + 1}</span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{f.field_label} {f.required && <span className="text-red-400">*</span>}</p>
                  <p className="text-xs text-zinc-500 font-mono">{f.field_name} · {f.field_type}{f.visible_in_list ? ' · in list' : ''}</p>
                </div>
              </div>
              <div className="flex items-center gap-1">
                <button onClick={() => move(idx, -1)} disabled={idx === 0} className="p-1.5 text-zinc-400 hover:text-yellow-400 disabled:opacity-30" data-testid={`cf-up-${idx}`}><ArrowUp size={14} /></button>
                <button onClick={() => move(idx, 1)} disabled={idx === fields.length - 1} className="p-1.5 text-zinc-400 hover:text-yellow-400 disabled:opacity-30" data-testid={`cf-down-${idx}`}><ArrowDown size={14} /></button>
                <button onClick={() => openEdit(f)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`cf-edit-${f.field_name}`}><Pencil size={14} /></button>
                <button onClick={() => del(f.field_name)} className="p-1.5 text-zinc-400 hover:text-red-400" data-testid={`cf-delete-${f.field_name}`}><Trash size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit Field: ${editing.field_name}` : 'Add Custom Field'} size="md">
        <form onSubmit={save} data-testid="cf-form">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Field Name (snake_case)" required>
              <TextInput value={form.field_name || ''} onChange={(v) => setForm({...form, field_name: v.toLowerCase().replace(/[^a-z0-9_]/g, '_')})} disabled={!!editing} required />
            </FormField>
            <FormField label="Display Label" required>
              <TextInput value={form.field_label || ''} onChange={(v) => setForm({...form, field_label: v})} required />
            </FormField>
            <FormField label="Type">
              <Select value={form.field_type} onChange={(v) => setForm({...form, field_type: v})} options={FIELD_TYPES} />
            </FormField>
            <FormField label="Order">
              <TextInput type="number" value={form.order} onChange={(v) => setForm({...form, order: parseInt(v) || 0})} />
            </FormField>
            {form.field_type === 'select' && (
              <div className="md:col-span-2">
                <FormField label="Options (one per line)">
                  <textarea value={form.options || ''} onChange={(e) => setForm({...form, options: e.target.value})} className="input-field w-full" rows={4} placeholder="Option A&#10;Option B&#10;Option C" />
                </FormField>
              </div>
            )}
            <div className="md:col-span-2">
              <FormField label="Help text (optional)">
                <TextInput value={form.help_text || ''} onChange={(v) => setForm({...form, help_text: v})} />
              </FormField>
            </div>
            <div className="md:col-span-2 flex items-center gap-6">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!form.required} onChange={(e) => setForm({...form, required: e.target.checked})} className="accent-yellow-400" />
                <span className="text-sm">Required</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!form.visible_in_list} onChange={(e) => setForm({...form, visible_in_list: e.target.checked})} className="accent-yellow-400" />
                <span className="text-sm">Show in list view</span>
              </label>
            </div>
          </div>
          <FormActions onCancel={() => setModalOpen(false)} />
        </form>
      </Modal>
    </div>
  );
}

function BrandingTab() {
  const { api } = useAuth();
  const { branding, reload } = useBranding();
  const [form, setForm] = useState(branding);
  const [saving, setSaving] = useState(false);

  useEffect(() => { setForm(branding); }, [branding]);

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/api/settings/branding', form);
      await reload();
      toast.success('Branding updated');
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to save');
    } finally { setSaving(false); }
  };

  return (
    <div className="space-y-4" data-testid="branding-tab">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Site Name</label>
          <input type="text" value={form.site_name || ''} onChange={(e) => setForm({...form, site_name: e.target.value})} className="input-field w-full" data-testid="branding-site-name" />
        </div>
        <div>
          <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Company Name</label>
          <input type="text" value={form.company_name || ''} onChange={(e) => setForm({...form, company_name: e.target.value})} className="input-field w-full" data-testid="branding-company" />
        </div>
        <div>
          <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Tagline</label>
          <input type="text" value={form.tagline || ''} onChange={(e) => setForm({...form, tagline: e.target.value})} className="input-field w-full" />
        </div>
        <div>
          <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Primary Color (hex)</label>
          <div className="flex items-center gap-2">
            <input type="color" value={form.primary_color || '#facc15'} onChange={(e) => setForm({...form, primary_color: e.target.value})} className="h-10 w-14 border border-zinc-800 bg-zinc-900" />
            <input type="text" value={form.primary_color || ''} onChange={(e) => setForm({...form, primary_color: e.target.value})} className="input-field flex-1" data-testid="branding-color" />
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Logo URL</label>
          <input type="text" value={form.logo_url || ''} onChange={(e) => setForm({...form, logo_url: e.target.value})} placeholder="https://…/logo.png" className="input-field w-full" data-testid="branding-logo" />
        </div>
      </div>

      <div className="pt-6 mt-6 border-t border-zinc-800">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-yellow-400 mb-4">Login Page</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Login Title</label>
            <input type="text" value={form.login_title || ''} onChange={(e) => setForm({...form, login_title: e.target.value})} className="input-field w-full" data-testid="branding-login-title" />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Login Subtitle</label>
            <input type="text" value={form.login_subtitle || ''} onChange={(e) => setForm({...form, login_subtitle: e.target.value})} className="input-field w-full" />
          </div>
          <div className="md:col-span-2">
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Login Background URL (optional)</label>
            <input type="text" value={form.login_background_url || ''} onChange={(e) => setForm({...form, login_background_url: e.target.value})} placeholder="https://…/background.jpg" className="input-field w-full" />
          </div>
          <div className="md:col-span-2 flex items-center gap-2">
            <input type="checkbox" id="show-creds" checked={!!form.login_show_default_credentials} onChange={(e) => setForm({...form, login_show_default_credentials: e.target.checked})} className="accent-yellow-400" />
            <label htmlFor="show-creds" className="text-sm text-zinc-300">Show default credentials on login page</label>
          </div>
        </div>
      </div>

      <div className="pt-4">
        <button onClick={save} disabled={saving} className="btn-primary" data-testid="branding-save-btn">{saving ? 'Saving…' : 'Save Branding'}</button>
      </div>

      <CalendarAndExpirySection />
    </div>
  );
}

function CalendarAndExpirySection() {
  const { api } = useAuth();
  const [icsUrl, setIcsUrl] = useState('');
  const [leadTime, setLeadTime] = useState({ days_warning: 30, days_critical: 7 });
  const [savingLT, setSavingLT] = useState(false);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await api.get('/api/expiry/upcoming?days=1');
        if (data.lead_time) setLeadTime(data.lead_time);
      } catch (e) { /* ignore */ }
    })();
  }, [api]);

  const rotateToken = async () => {
    try {
      const { data } = await api.post('/api/expiry/calendar-token', {});
      setIcsUrl(data.url);
      toast.success('Calendar token created. Copy the URL to subscribe in Outlook.');
    } catch (e) { toast.error('Failed to create token'); }
  };

  const saveLT = async () => {
    setSavingLT(true);
    try {
      await api.put('/api/expiry/lead-time', leadTime);
      toast.success('Lead time saved');
    } catch (e) { toast.error('Save failed'); }
    finally { setSavingLT(false); }
  };

  return (
    <div className="pt-6 mt-6 border-t border-zinc-800 space-y-6" data-testid="expiry-config-section">
      <div>
        <h3 className="text-sm font-semibold uppercase tracking-wider text-yellow-400 mb-3">Expiry Lead Time</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-md">
          <div>
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Warning (days)</label>
            <input type="number" value={leadTime.days_warning} onChange={(e) => setLeadTime({...leadTime, days_warning: parseInt(e.target.value) || 30})} className="input-field w-full" data-testid="lead-warning" />
          </div>
          <div>
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Critical (days)</label>
            <input type="number" value={leadTime.days_critical} onChange={(e) => setLeadTime({...leadTime, days_critical: parseInt(e.target.value) || 7})} className="input-field w-full" data-testid="lead-critical" />
          </div>
        </div>
        <button onClick={saveLT} disabled={savingLT} className="btn-primary mt-3" data-testid="lead-save-btn">{savingLT ? 'Saving…' : 'Save Lead Time'}</button>
      </div>

      <div>
        <h3 className="text-sm font-semibold uppercase tracking-wider text-yellow-400 mb-3">Outlook Calendar Subscription</h3>
        <p className="text-xs text-zinc-400 mb-3">Generate a calendar feed URL. In Outlook: <strong>Add Calendar → From Internet</strong> → paste the URL below. All PAT/Training/Tool calibration due dates appear in your Outlook calendar with 7-day reminders.</p>
        <button onClick={rotateToken} className="btn-secondary" data-testid="ics-token-btn">Generate Calendar Feed URL</button>
        {icsUrl && (
          <div className="mt-3 p-3 bg-zinc-900 border border-zinc-800 break-all" data-testid="ics-url-box">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-2">Subscribe URL (paste in Outlook/Google Calendar)</p>
            <code className="text-xs text-yellow-400 font-mono">{icsUrl}</code>
          </div>
        )}
      </div>
    </div>
  );
}

const MENU_LABELS = {
  '/': 'Dashboard', '/assets': 'Assets', '/work-orders': 'Work Orders', '/parts': 'Parts',
  '/tools': 'Tools', '/employees': 'Employees', '/projects': 'Project Info',
  '/order-tracking': 'Order Tracking', '/pat-tests': 'PAT Tests', '/calibration': 'Calibration',
  '/training': 'Training', '/approvals': 'Approvals', '/reliability': 'Reliability',
  '/reports': 'Reports', '/settings': 'Settings'
};

function MenuOrderTab() {
  const { api } = useAuth();
  const { reload: reloadMenus } = useMenu();
  const [menus, setMenus] = useState([]); // [{path,label,icon,hidden}, ...]
  const [labels, setLabels] = useState({});
  const [icons, setIcons] = useState({});
  const [editPath, setEditPath] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { load(); }, []); // eslint-disable-line

  const load = async () => {
    try {
      const { data } = await api.get('/api/settings/menu-order');
      setMenus(data.menus || []);
      setLabels(data.labels || {});
      setIcons(data.icons || {});
    } catch (e) { console.warn('load menu order failed', e); }
  };

  const move = (idx, dir) => {
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= menus.length) return;
    const next = [...menus];
    [next[idx], next[newIdx]] = [next[newIdx], next[idx]];
    setMenus(next);
  };

  const toggleHidden = (path) => {
    if (path === '/settings') { toast.warning('Settings menu cannot be hidden'); return; }
    setMenus(menus.map((m) => m.path === path ? { ...m, hidden: !m.hidden } : m));
  };

  const renameMenu = (path, newLabel) => {
    setLabels({ ...labels, [path]: newLabel });
    setMenus(menus.map((m) => m.path === path ? { ...m, label: newLabel } : m));
  };

  const setIcon = (path, newIcon) => {
    setIcons({ ...icons, [path]: newIcon });
    setMenus(menus.map((m) => m.path === path ? { ...m, icon: newIcon } : m));
  };

  const save = async () => {
    setSaving(true);
    try {
      const order = menus.map((m) => m.path);
      const hidden = menus.filter((m) => m.hidden).map((m) => m.path);
      await api.put('/api/settings/menu-order', { order, hidden, labels, icons });
      toast.success('Menu order saved. Reflecting live…');
      await reloadMenus();
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Save failed');
    } finally { setSaving(false); }
  };

  const reset = async () => {
    if (!window.confirm('Reset to default order?')) return;
    try {
      await api.put('/api/settings/menu-order', { order: [], hidden: [], labels: {}, icons: {} });
      toast.success('Reset done.');
      await reloadMenus();
      load();
    } catch (e) { toast.error(e.response?.data?.detail || 'Reset failed'); }
  };

  const ICON_CHOICES = ['House', 'Briefcase', 'Users', 'Package', 'ClipboardText', 'Wrench', 'ShoppingCart', 'Lightning', 'Toolbox', 'GraduationCap', 'ChartBar', 'Bell', 'Gear', 'List', 'CalendarBlank', 'ChartLineUp', 'Database'];

  return (
    <div className="space-y-4" data-testid="menu-order-tab">
      <p className="text-xs text-zinc-500">Reorder with arrows · Rename inline · Pick an icon · Eye toggles visibility. Changes apply live across the sidebar after Save.</p>
      <div className="border border-zinc-800">
        {menus.map((m, idx) => (
          <div key={m.path} className="flex items-center justify-between p-3 border-b border-zinc-800 hover:bg-zinc-900" data-testid={`menu-row-${m.path.replace(/^\//, '').replace(/\//g, '-') || 'root'}`}>
            <div className="flex items-center gap-3 flex-1">
              <span className="text-xs text-zinc-600 font-mono w-6">{idx + 1}</span>
              {editPath === m.path ? (
                <input
                  type="text"
                  value={m.label}
                  onChange={(e) => renameMenu(m.path, e.target.value)}
                  onBlur={() => setEditPath(null)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setEditPath(null); }}
                  autoFocus
                  className="input-field text-sm w-44"
                  data-testid={`menu-label-input-${idx}`}
                />
              ) : (
                <button onClick={() => setEditPath(m.path)} className={`text-sm text-left hover:text-yellow-400 ${m.hidden ? 'text-zinc-600 line-through' : ''}`} data-testid={`menu-rename-${idx}`}>{m.label}</button>
              )}
              <select value={m.icon || ''} onChange={(e) => setIcon(m.path, e.target.value)} className="input-field text-xs w-32" data-testid={`menu-icon-${idx}`}>
                {ICON_CHOICES.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
              </select>
              <span className="text-[10px] text-zinc-600 font-mono">{m.path}</span>
            </div>
            <div className="flex items-center gap-1">
              <button onClick={() => move(idx, -1)} disabled={idx === 0} className="p-1.5 text-zinc-400 hover:text-yellow-400 disabled:opacity-30" title="Move up" data-testid={`menu-up-${idx}`}>
                <ArrowUp size={14} />
              </button>
              <button onClick={() => move(idx, 1)} disabled={idx === menus.length - 1} className="p-1.5 text-zinc-400 hover:text-yellow-400 disabled:opacity-30" title="Move down" data-testid={`menu-down-${idx}`}>
                <ArrowDown size={14} />
              </button>
              <button onClick={() => toggleHidden(m.path)} className="p-1.5 text-zinc-400 hover:text-yellow-400" title={m.hidden ? 'Show' : 'Hide'} data-testid={`menu-toggle-${idx}`}>
                {m.hidden ? <EyeSlash size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <button onClick={save} disabled={saving} className="btn-primary" data-testid="menu-save-btn">{saving ? 'Saving…' : 'Save Menu Order'}</button>
        <button onClick={reset} className="btn-secondary" data-testid="menu-reset-btn">Reset to Default</button>
      </div>
    </div>
  );
}

const IMPORT_RESOURCES = [
  { id: 'work-orders', label: 'Work Orders' },
  { id: 'assets', label: 'Assets' },
  { id: 'parts', label: 'Parts' },
  { id: 'employees', label: 'Employees' },
  { id: 'projects', label: 'Project Info' },
  { id: 'order-tracking', label: 'Order Tracking' },
  { id: 'pat-tests', label: 'PAT Tests' },
  { id: 'training', label: 'Training' },
  { id: 'tools', label: 'Tools' },
  { id: 'calibration', label: 'Calibration' },
];

function ExcelImportTab() {
  const { api } = useAuth();
  const [resource, setResource] = useState('assets');
  const [file, setFile] = useState(null);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const handleImport = async () => {
    if (!file) { toast.error('Select an .xlsx file first'); return; }
    setBusy(true); setResult(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await api.post(`/api/reports/${resource}/import-xlsx`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setResult(data);
      toast.success(`Imported: ${data.inserted} new, ${data.updated} updated, ${data.skipped} skipped`);
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Import failed');
    } finally { setBusy(false); }
  };

  const downloadTemplate = async () => {
    try {
      const { data } = await api.get(`/api/reports/${resource}/xlsx`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url; a.download = `${resource}_template.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error('Template download failed');
    }
  };

  return (
    <div className="space-y-4" data-testid="excel-import-tab">
      <p className="text-xs text-zinc-500">Excel-dən kütləvi məlumat yüklə. Excel-də başlıq sətrindəki sahə adları DB sahələrinə uyğun olmalıdır (məs. <code className="text-yellow-400">asset_id, description, category</code>). Mövcud qeyd unikal açar ilə tapılsa yenilənir, yoxsa yenisi yaradılır.</p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Module / Menu</label>
          <select value={resource} onChange={(e) => setResource(e.target.value)} className="input-field w-full" data-testid="import-resource-select">
            {IMPORT_RESOURCES.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </div>
        <div>
          <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Excel File (.xlsx)</label>
          <input type="file" accept=".xlsx" onChange={(e) => setFile(e.target.files?.[0])} className="input-field w-full" data-testid="import-file-input" />
        </div>
      </div>

      <div className="flex gap-2 flex-wrap">
        <button onClick={handleImport} disabled={busy || !file} className="btn-primary flex items-center gap-2" data-testid="import-submit-btn">
          <Upload size={16} /> {busy ? 'Importing…' : 'Import to Database'}
        </button>
        <button onClick={downloadTemplate} className="btn-secondary flex items-center gap-2" data-testid="download-template-btn">
          <Download size={16} /> Download Current Data as Template
        </button>
      </div>

      {result && (
        <div className="mt-4 p-4 bg-zinc-900 border border-zinc-800 text-sm" data-testid="import-result">
          <p className="font-semibold mb-2 text-yellow-400">Import Summary</p>
          <ul className="text-xs space-y-1 font-mono">
            <li>Inserted (new): <span className="text-green-400">{result.inserted}</span></li>
            <li>Updated (existing): <span className="text-blue-400">{result.updated}</span></li>
            <li>Skipped (errors): <span className="text-red-400">{result.skipped}</span></li>
            <li>Total: <span className="text-zinc-300">{result.total}</span></li>
          </ul>
          {result.errors && result.errors.length > 0 && (
            <details className="mt-3">
              <summary className="text-xs text-red-400 cursor-pointer">View {result.errors.length} error(s)</summary>
              <pre className="mt-2 text-[10px] text-zinc-400 overflow-x-auto">{JSON.stringify(result.errors, null, 2)}</pre>
            </details>
          )}
        </div>
      )}
    </div>
  );
}

function Settings() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('users');

  return (
    <div className="space-y-6" data-testid="settings-page">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{t('settings')}</h1>
        <p className="text-sm text-zinc-400 mt-1">System configuration and administration</p>
      </div>

      <div className="border-b border-zinc-800 flex flex-wrap">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-3 text-sm font-semibold uppercase tracking-wider border-b-2 transition-colors ${
                activeTab === tab.id ? 'border-yellow-400 text-yellow-400' : 'border-transparent text-zinc-400 hover:text-zinc-100'
              }`}
              data-testid={`settings-tab-${tab.id}`}
            >
              <Icon size={16} />
              {t(tab.label)}
            </button>
          );
        })}
      </div>

      <div className="card p-6">
        {activeTab === 'users' && <UsersTab />}
        {activeTab === 'roles' && <PermissionsTab />}
        {activeTab === 'lists' && <ListsTab />}
        {activeTab === 'custom-fields' && <CustomFieldsTab />}
        {activeTab === 'branding' && <BrandingTab />}
        {activeTab === 'menu' && <MenuOrderTab />}
        {activeTab === 'import' && <ExcelImportTab />}
        {activeTab === 'audit' && <AuditTab />}
        {activeTab === 'backup' && <BackupTab />}
      </div>
    </div>
  );
}

export default Settings;

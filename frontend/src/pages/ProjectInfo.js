import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Pencil, Trash, MagnifyingGlass, DownloadSimple, UploadSimple, FileXls, X, Funnel, Paperclip } from '@phosphor-icons/react';
import { toast } from 'sonner';
import Modal from '../components/Modal';
import Pagination from '../components/Pagination';
import { useDebounce } from '../hooks/useDebounce';

const STATUS_OPTIONS = ['Active', 'On Hold', 'Completed', 'Cancelled', 'Planning'];

// Canonical fields in exact order from the spec
const COLUMNS = [
  { key: 'project_wbs', label: 'Project WBS', filter: 'text', required: true, unique: true },
  { key: 'project_name', label: 'Project Name', filter: 'text', required: true },
  { key: 'client', label: 'Client', filter: 'text' },
  { key: 'location', label: 'Location', filter: 'text' },
  { key: 'start_date', label: 'Start Date', filter: 'date', type: 'date' },
  { key: 'end_date', label: 'End Date', filter: 'date', type: 'date' },
  { key: 'project_status', label: 'Project Status', filter: 'select', options: STATUS_OPTIONS },
  { key: 'project_manager', label: 'Project Manager', filter: 'text' },
  { key: 'description', label: 'Description', type: 'textarea' },
  { key: 'document_folder_path', label: 'Document Folder Path', type: 'file' }
];

const RESOURCE = 'projects';

function matchesFilter(value, filter, type) {
  if (!filter) return true;
  if (value === null || value === undefined) return false;
  const s = String(value).toLowerCase();
  if (type === 'date') return s.startsWith(filter.toLowerCase());
  return s.includes(filter.toLowerCase());
}

export default function ProjectInfo() {
  const { api } = useAuth();
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [skip, setSkip] = useState(0);
  const [limit] = useState(25);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 350);
  const [colFilters, setColFilters] = useState({});
  const [showFilters, setShowFilters] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState(null);
  const [importResult, setImportResult] = useState(null);
  const [importHeaders, setImportHeaders] = useState([]);
  const [importMapping, setImportMapping] = useState({});
  const [importBusy, setImportBusy] = useState(false);
  const fileUploadRef = useRef(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ paged: '1', skip: String(skip), limit: String(limit) });
      if (debouncedSearch) params.set('q', debouncedSearch);
      const { data } = await api.get(`/api/${RESOURCE}?${params.toString()}`);
      setRows(data.items || []);
      setTotal(data.total || 0);
    } catch (e) {
      toast.error('Failed to load projects');
    } finally { setLoading(false); }
  }, [api, skip, limit, debouncedSearch]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setSkip(0); }, [debouncedSearch]);

  // Apply per-column filters client-side on the current page (server search covers global search)
  const visibleRows = rows.filter((r) => {
    for (const c of COLUMNS) {
      if (colFilters[c.key] && !matchesFilter(r[c.key], colFilters[c.key], c.type)) return false;
    }
    return true;
  });

  // ---- CRUD ----
  const openCreate = () => {
    setEditing(null);
    setForm({ project_status: 'Active' });
    setModalOpen(true);
  };
  const openEdit = (r) => {
    setEditing(r);
    setForm({ ...r });
    setModalOpen(true);
  };
  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/api/${RESOURCE}/${encodeURIComponent(editing.project_wbs)}`, form);
        toast.success('Project updated');
      } else {
        await api.post(`/api/${RESOURCE}`, form);
        toast.success('Project created');
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Save failed');
    } finally { setSaving(false); }
  };
  const del = async (wbs) => {
    if (!window.confirm(`Delete project ${wbs}?`)) return;
    try {
      await api.delete(`/api/${RESOURCE}/${encodeURIComponent(wbs)}`);
      toast.success('Deleted');
      load();
    } catch (err) { toast.error('Delete failed'); }
  };

  // ---- File upload (Document Folder Path) ----
  const uploadDocFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('resource_type', 'project');
    fd.append('resource_id', form.project_wbs || 'new');
    try {
      const { data } = await api.post('/api/files/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      const url = `${process.env.REACT_APP_BACKEND_URL || ''}/api/files/download/${data.file_id}`;
      setForm({ ...form, document_folder_path: url, document_file_name: data.original_filename || file.name });
      toast.success('File uploaded');
    } catch (err) { toast.error('Upload failed'); }
    if (fileUploadRef.current) fileUploadRef.current.value = '';
  };

  // ---- Excel template / export ----
  const downloadTemplate = async () => {
    try {
      const res = await api.get(`/api/reports/${RESOURCE}/template.xlsx`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url; a.download = `${RESOURCE}_template.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      window.URL.revokeObjectURL(url);
    } catch { toast.error('Template download failed'); }
  };
  const exportCurrent = async () => {
    try {
      // Use canonical xlsx export (server returns all rows; for fully filter-aware export we'd build CSV client-side, but server xlsx is the standard template)
      const res = await api.get(`/api/reports/${RESOURCE}/xlsx`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url; a.download = `${RESOURCE}_export.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      window.URL.revokeObjectURL(url);
    } catch { toast.error('Export failed'); }
  };

  // ---- Excel import ----
  const onPickImportFile = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setImportFile(f);
    setImportResult(null);
    // Try to peek headers using FileReader + read first row via SheetJS-less approach: send to backend? simpler — read via FileReader binary and use openpyxl on backend later
    // For wizard mapping we just need the user to confirm canonical mapping; assume header row matches DB fields
    try {
      const buf = await f.arrayBuffer();
      // Lightweight peek: detect CSV-like header by reading first 8KB
      const text = new TextDecoder().decode(buf.slice(0, 4096));
      // Just default to canonical fields — server validates
      const canonicalHeaders = COLUMNS.map((c) => c.key);
      setImportHeaders(canonicalHeaders);
      const m = {}; canonicalHeaders.forEach((h) => { m[h] = h; });
      setImportMapping(m);
    } catch {
      setImportHeaders([]);
    }
  };

  const runImport = async () => {
    if (!importFile) { toast.error('Select a file'); return; }
    setImportBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      const { data } = await api.post(`/api/reports/${RESOURCE}/import-xlsx`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setImportResult(data);
      if (data.skipped === 0) toast.success(`Imported ${data.inserted} new, ${data.updated} updated`);
      else toast.warning(`Imported with ${data.skipped} errors`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Import failed');
    } finally { setImportBusy(false); }
  };

  return (
    <div className="space-y-6" data-testid="project-info-page">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Project Info</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{total} records{debouncedSearch ? ` · search: "${debouncedSearch}"` : ''}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setShowFilters(!showFilters)} className={`btn-secondary flex items-center gap-2 ${showFilters ? 'bg-yellow-400/10 text-yellow-400' : ''}`} data-testid="toggle-filters-btn"><Funnel size={16} /> Filters</button>
          <button onClick={downloadTemplate} className="btn-secondary flex items-center gap-2" data-testid="download-template-btn"><FileXls size={16} /> Template</button>
          <button onClick={exportCurrent} className="btn-secondary flex items-center gap-2" data-testid="export-btn"><DownloadSimple size={16} /> Export</button>
          <button onClick={() => { setImportOpen(true); setImportFile(null); setImportResult(null); }} className="btn-secondary flex items-center gap-2" data-testid="import-btn"><UploadSimple size={16} /> Import</button>
          <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-btn"><Plus size={16} weight="bold" /> New Project</button>
        </div>
      </div>

      {/* Global search */}
      <div className="relative max-w-md">
        <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} className="input-field w-full pl-9" data-testid="global-search-input" />
      </div>

      {/* Table */}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[1100px]">
          <thead>
            <tr className="border-b border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-500">
              <th className="text-left py-3 px-3 w-12">#</th>
              {COLUMNS.map((c) => <th key={c.key} className="text-left py-3 px-3">{c.label}</th>)}
              <th className="text-right py-3 px-3 w-24">Actions</th>
            </tr>
            {showFilters && (
              <tr className="border-b border-zinc-800 bg-zinc-950">
                <th className="py-2 px-2"></th>
                {COLUMNS.map((c) => (
                  <th key={c.key} className="py-2 px-2">
                    {c.filter === 'select' ? (
                      <select value={colFilters[c.key] || ''} onChange={(e) => setColFilters({ ...colFilters, [c.key]: e.target.value })} className="input-field w-full text-xs" data-testid={`col-filter-${c.key}`}>
                        <option value="">All</option>
                        {c.options.map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : c.filter === 'date' ? (
                      <input type="text" value={colFilters[c.key] || ''} onChange={(e) => setColFilters({ ...colFilters, [c.key]: e.target.value })} className="input-field w-full text-xs" data-testid={`col-filter-${c.key}`} />
                    ) : c.filter ? (
                      <input type="text" value={colFilters[c.key] || ''} onChange={(e) => setColFilters({ ...colFilters, [c.key]: e.target.value })} className="input-field w-full text-xs" data-testid={`col-filter-${c.key}`} />
                    ) : null}
                  </th>
                ))}
                <th></th>
              </tr>
            )}
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={COLUMNS.length + 2} className="py-12 text-center text-zinc-500 text-xs">Loading…</td></tr>
            ) : visibleRows.length === 0 ? (
              <tr><td colSpan={COLUMNS.length + 2} className="py-12 text-center text-zinc-500 text-xs">No projects. Click <strong>New Project</strong> to add one.</td></tr>
            ) : visibleRows.map((r, idx) => (
              <tr key={r.project_wbs} className="border-b border-zinc-800 hover:bg-zinc-900" data-testid={`row-${r.project_wbs}`}>
                <td className="py-2 px-3 font-mono text-xs text-zinc-500">{skip + idx + 1}</td>
                {COLUMNS.map((c) => (
                  <td key={c.key} className="py-2 px-3 text-xs">
                    {c.type === 'file' && r[c.key] ? (
                      <a href={r[c.key]} target="_blank" rel="noreferrer" className="text-yellow-400 hover:underline inline-flex items-center gap-1" data-testid={`row-file-${r.project_wbs}`}>
                        <Paperclip size={12} /> {r.document_file_name || 'View'}
                      </a>
                    ) : c.key === 'project_status' ? (
                      <span className={`px-2 py-0.5 text-[10px] uppercase tracking-wider border ${
                        r[c.key] === 'Active' ? 'bg-green-500/10 text-green-400 border-green-500' :
                        r[c.key] === 'Completed' ? 'bg-blue-500/10 text-blue-400 border-blue-500' :
                        r[c.key] === 'On Hold' ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500' :
                        r[c.key] === 'Cancelled' ? 'bg-red-500/10 text-red-400 border-red-500' :
                        'bg-zinc-800 text-zinc-400'
                      }`}>{r[c.key] || '-'}</span>
                    ) : c.key === 'project_wbs' ? (
                      <span className="font-mono text-yellow-400">{r[c.key]}</span>
                    ) : c.type === 'date' && r[c.key] ? (
                      <span className="font-mono">{String(r[c.key]).slice(0, 10)}</span>
                    ) : (
                      <span className="text-zinc-300">{r[c.key] || '-'}</span>
                    )}
                  </td>
                ))}
                <td className="py-2 px-3 text-right">
                  <button onClick={() => openEdit(r)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`edit-${r.project_wbs}`}><Pencil size={14} /></button>
                  <button onClick={() => del(r.project_wbs)} className="p-1.5 text-zinc-400 hover:text-red-400" data-testid={`delete-${r.project_wbs}`}><Trash size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination skip={skip} limit={limit} total={total} onChange={({ skip: s }) => setSkip(s)} />
      </div>

      {/* Add/Edit modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit: ${editing.project_wbs}` : 'New Project'} size="lg">
        <form onSubmit={save} data-testid="project-form">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {COLUMNS.map((c) => {
              if (c.type === 'textarea') {
                return (
                  <div key={c.key} className="md:col-span-2">
                    <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">{c.label}</label>
                    <textarea value={form[c.key] || ''} onChange={(e) => setForm({ ...form, [c.key]: e.target.value })} className="input-field w-full" rows={3} data-testid={`field-${c.key}`} />
                  </div>
                );
              }
              if (c.type === 'file') {
                return (
                  <div key={c.key} className="md:col-span-2">
                    <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">{c.label}</label>
                    <div className="flex items-center gap-2">
                      <input type="text" value={form[c.key] || ''} onChange={(e) => setForm({ ...form, [c.key]: e.target.value })} className="input-field flex-1" data-testid={`field-${c.key}`} />
                      <input type="file" ref={fileUploadRef} onChange={uploadDocFile} className="hidden" />
                      <button type="button" onClick={() => fileUploadRef.current?.click()} className="btn-secondary text-xs flex items-center gap-1" data-testid={`upload-${c.key}`}><UploadSimple size={14} /> Upload</button>
                      {form[c.key] && form[c.key].startsWith('http') && (
                        <a href={form[c.key]} target="_blank" rel="noreferrer" className="btn-secondary text-xs">View</a>
                      )}
                    </div>
                  </div>
                );
              }
              if (c.type === 'date') {
                return (
                  <div key={c.key}>
                    <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">{c.label}{c.required && <span className="text-red-400"> *</span>}</label>
                    <input type="date" value={String(form[c.key] || '').slice(0, 10)} onChange={(e) => setForm({ ...form, [c.key]: e.target.value })} className="input-field w-full" required={c.required} data-testid={`field-${c.key}`} />
                  </div>
                );
              }
              if (c.filter === 'select') {
                return (
                  <div key={c.key}>
                    <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">{c.label}{c.required && <span className="text-red-400"> *</span>}</label>
                    <select value={form[c.key] || ''} onChange={(e) => setForm({ ...form, [c.key]: e.target.value })} className="input-field w-full" required={c.required} data-testid={`field-${c.key}`}>
                      <option value="">— Select —</option>
                      {c.options.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                );
              }
              return (
                <div key={c.key}>
                  <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">{c.label}{c.required && <span className="text-red-400"> *</span>}</label>
                  <input type="text" value={form[c.key] || ''} onChange={(e) => setForm({ ...form, [c.key]: e.target.value })} className="input-field w-full" required={c.required} disabled={c.unique && !!editing} data-testid={`field-${c.key}`} />
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-zinc-800">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary" data-testid="save-btn">{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      </Modal>

      {/* Import modal */}
      <Modal isOpen={importOpen} onClose={() => setImportOpen(false)} title="Import Projects from Excel" size="md">
        <div className="space-y-4" data-testid="import-modal">
          <div>
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Select .xlsx file</label>
            <input type="file" accept=".xlsx" onChange={onPickImportFile} className="input-field w-full" data-testid="import-file-input" />
            <p className="text-[10px] text-zinc-500 mt-1">Use the canonical column headers from the template. Existing project_wbs values will be updated; new ones inserted.</p>
          </div>

          {importHeaders.length > 0 && (
            <div className="border border-zinc-800 p-3 bg-zinc-950" data-testid="import-mapping">
              <p className="text-[10px] uppercase tracking-wider text-zinc-500 mb-2">Column Mapping (Excel → Database)</p>
              <div className="grid grid-cols-2 gap-1 text-xs">
                {importHeaders.map((h) => (
                  <React.Fragment key={h}>
                    <code className="text-zinc-400 font-mono">{h}</code>
                    <code className="text-yellow-400 font-mono">→ {importMapping[h] || '(skip)'}</code>
                  </React.Fragment>
                ))}
              </div>
            </div>
          )}

          {importResult && (
            <div className="border border-zinc-800 p-3 bg-zinc-950 text-xs" data-testid="import-result">
              <p className="text-yellow-400 font-semibold mb-2">Result</p>
              <ul className="font-mono space-y-1">
                <li>Inserted: <span className="text-green-400">{importResult.inserted}</span></li>
                <li>Updated: <span className="text-blue-400">{importResult.updated}</span></li>
                <li>Skipped (errors): <span className="text-red-400">{importResult.skipped}</span></li>
                <li>Total rows: <span className="text-zinc-300">{importResult.total}</span></li>
              </ul>
              {importResult.errors && importResult.errors.length > 0 && (
                <details className="mt-3">
                  <summary className="text-red-400 cursor-pointer text-[10px]">Show {importResult.errors.length} validation error(s)</summary>
                  <pre className="mt-2 text-[10px] text-zinc-400 max-h-40 overflow-y-auto">{JSON.stringify(importResult.errors, null, 2)}</pre>
                </details>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-4 border-t border-zinc-800">
            <button type="button" onClick={() => setImportOpen(false)} className="btn-secondary">Close</button>
            <button onClick={runImport} disabled={!importFile || importBusy} className="btn-primary flex items-center gap-2" data-testid="import-submit-btn">
              <UploadSimple size={14} /> {importBusy ? 'Importing…' : 'Validate & Save'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

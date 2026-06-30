/**
 * Reusable CRUD module — the canonical pattern for every Glensol CMMS table.
 * Features: server-paged table, global search, per-column filters, CRUD modal,
 * Excel template / export / import, file uploads, linked dropdowns w/ auto-fill,
 * date pickers, computed (read-only) fields, status colour badges.
 *
 * config = {
 *   resource: 'projects',                 // backend resource key (matches /api/<resource> + /api/reports/<resource>/*)
 *   reportsResource: 'projects',          // override key for reports (e.g. 'work-orders' vs 'work_orders')
 *   idKey: 'project_wbs',                 // primary key used in URLs and uniqueness
 *   title: 'Project Info',
 *   columns: [
 *     { key, label,
 *       type?: 'text'|'textarea'|'date'|'number'|'file'|'select'|'linked'|'computed'|'boolean',
 *       options?: [...],                  // for select
 *       linkedResource?: 'projects',      // for linked
 *       linkedIdField?: 'project_wbs',    // option value
 *       linkedLabelField?: 'project_name',// option label
 *       autoFill?: { from: { srcField: 'localField' } }, // when linked option chosen, copy srcField->localField
 *       filter?: 'text'|'select'|'date'|false,
 *       required?: boolean,
 *       unique?: boolean,                 // disable in edit
 *       statusColors?: { Active: 'green', ... },
 *       hidden?: boolean,                 // hide from table
 *       formHidden?: boolean,             // hide from form
 *       computeFn?: (form) => value,      // computed in form (read-only)
 *       showFullValue?: boolean
 *     }, ...
 *   ],
 *   readOnly?: boolean,                   // disables Create/Edit/Delete/Import (used for Reliability)
 *   beforeSave?: (form) => form,
 * }
 */
import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Pencil, Trash, MagnifyingGlass, DownloadSimple, UploadSimple, FileXls, Funnel, Paperclip } from '@phosphor-icons/react';
import { toast } from 'sonner';
import Modal from './Modal';
import Pagination from './Pagination';
import { useDebounce } from '../hooks/useDebounce';

function matchesFilter(value, filter, type) {
  if (!filter) return true;
  if (value === null || value === undefined || value === '') return false;
  const s = String(value).toLowerCase();
  if (type === 'date') return s.startsWith(filter.toLowerCase());
  return s.includes(filter.toLowerCase());
}

function applyComputed(form, columns) {
  let out = { ...form };
  for (const c of columns) {
    if (typeof c.computeFn === 'function') {
      const v = c.computeFn(out);
      if (v !== undefined) out[c.key] = v;
    }
  }
  return out;
}

export default function DataModule({ config }) {
  const { api } = useAuth();
  const {
    resource,
    reportsResource = resource,
    idKey,
    title,
    columns,
    readOnly = false,
    beforeSave,
    extraQuery = {},
  } = config;

  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [skip, setSkip] = useState(0);
  const limit = 25;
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
  const [importBusy, setImportBusy] = useState(false);

  // Cache of linked dropdown option lists, keyed by linkedResource.
  const [linkedCache, setLinkedCache] = useState({});
  const fileRefs = useRef({});

  // Load page data
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ paged: '1', skip: String(skip), limit: String(limit) });
      if (debouncedSearch) params.set('q', debouncedSearch);
      for (const [k, v] of Object.entries(extraQuery || {})) {
        if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
      }
      const { data } = await api.get(`/api/${resource}?${params.toString()}`);
      // Endpoints return either {items,total} (paged) or raw array
      if (Array.isArray(data)) {
        setRows(data);
        setTotal(data.length);
      } else {
        setRows(data.items || []);
        setTotal(data.total || 0);
      }
    } catch (e) {
      toast.error(`Failed to load ${title}`);
    } finally { setLoading(false); }
  }, [api, resource, skip, limit, debouncedSearch, title, extraQuery]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setSkip(0); }, [debouncedSearch]);

  // Preload linked dropdown sources once when modal opens
  useEffect(() => {
    if (!modalOpen) return;
    const linkedCols = columns.filter((c) => c.type === 'linked' && !linkedCache[c.linkedResource]);
    if (linkedCols.length === 0) return;
    (async () => {
      const next = { ...linkedCache };
      for (const c of linkedCols) {
        try {
          const { data } = await api.get(`/api/${c.linkedResource}?paged=1&limit=1000`);
          const items = Array.isArray(data) ? data : (data.items || []);
          next[c.linkedResource] = items;
        } catch { next[c.linkedResource] = []; }
      }
      setLinkedCache(next);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalOpen]);

  const visibleRows = useMemo(() => rows.filter((r) => {
    for (const c of columns) {
      if (colFilters[c.key] && !matchesFilter(r[c.key], colFilters[c.key], c.type)) return false;
    }
    return true;
  }), [rows, columns, colFilters]);

  // ---------- CRUD ----------
  const openCreate = () => {
    const initial = {};
    for (const c of columns) if (c.default !== undefined) initial[c.key] = c.default;
    setEditing(null);
    setForm(applyComputed(initial, columns));
    setModalOpen(true);
  };
  const openEdit = (r) => {
    setEditing(r);
    setForm(applyComputed({ ...r }, columns));
    setModalOpen(true);
  };
  const onFieldChange = (key, val, col) => {
    let next = { ...form, [key]: val };
    // Linked dropdown auto-fill
    if (col?.type === 'linked' && col.autoFill && val) {
      const src = (linkedCache[col.linkedResource] || []).find((x) => x[col.linkedIdField] === val);
      if (src) {
        for (const [srcField, localField] of Object.entries(col.autoFill)) {
          if (src[srcField] !== undefined) next[localField] = src[srcField];
        }
      }
    }
    next = applyComputed(next, columns);
    setForm(next);
  };
  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      let payload = applyComputed({ ...form }, columns);
      if (beforeSave) payload = beforeSave(payload);
      if (editing) {
        await api.put(`/api/${resource}/${encodeURIComponent(editing[idKey])}`, payload);
        toast.success(`${title}: record updated`);
      } else {
        await api.post(`/api/${resource}`, payload);
        toast.success(`${title}: record created`);
      }
      setModalOpen(false);
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Save failed');
    } finally { setSaving(false); }
  };
  const del = async (id) => {
    if (!window.confirm(`Delete ${id}?`)) return;
    try {
      await api.delete(`/api/${resource}/${encodeURIComponent(id)}`);
      toast.success('Deleted');
      load();
    } catch { toast.error('Delete failed'); }
  };

  // ---------- File upload ----------
  const uploadFile = async (key, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    fd.append('resource_type', resource);
    fd.append('resource_id', form[idKey] || 'new');
    try {
      const { data } = await api.post('/api/files/upload', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      const url = `${process.env.REACT_APP_BACKEND_URL || ''}/api/files/download/${data.file_id}`;
      setForm({ ...form, [key]: url, [`${key}_name`]: data.original_filename || file.name });
      toast.success('File uploaded');
    } catch { toast.error('Upload failed'); }
    if (fileRefs.current[key]) fileRefs.current[key].value = '';
  };

  // ---------- Excel ----------
  const downloadTemplate = async () => {
    try {
      const res = await api.get(`/api/reports/${reportsResource}/template.xlsx`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a'); a.href = url; a.download = `${reportsResource}_template.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); window.URL.revokeObjectURL(url);
    } catch { toast.error('Template download failed'); }
  };
  const exportXlsx = async () => {
    try {
      const res = await api.get(`/api/reports/${reportsResource}/xlsx`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(res.data);
      const a = document.createElement('a'); a.href = url; a.download = `${reportsResource}_export.xlsx`;
      document.body.appendChild(a); a.click(); a.remove(); window.URL.revokeObjectURL(url);
    } catch { toast.error('Export failed'); }
  };
  const runImport = async () => {
    if (!importFile) { toast.error('Select a file'); return; }
    setImportBusy(true);
    try {
      const fd = new FormData();
      fd.append('file', importFile);
      const { data } = await api.post(`/api/reports/${reportsResource}/import-xlsx`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setImportResult(data);
      if (data.skipped === 0) toast.success(`Imported ${data.inserted} new, ${data.updated} updated`);
      else toast.warning(`Imported with ${data.skipped} errors`);
      load();
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Import failed');
    } finally { setImportBusy(false); }
  };

  // ---------- Render ----------
  const visibleColumns = columns.filter((c) => !c.hidden);
  const formColumns = columns.filter((c) => !c.formHidden);

  return (
    <div className="space-y-6" data-testid={`${resource}-page`}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
          <p className="text-sm text-zinc-400 mt-1 font-mono">{total} records{debouncedSearch ? ` · search: "${debouncedSearch}"` : ''}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setShowFilters(!showFilters)} className={`btn-secondary flex items-center gap-2 ${showFilters ? 'bg-yellow-400/10 text-yellow-400' : ''}`} data-testid="toggle-filters-btn"><Funnel size={16} /> Filters</button>
          {!readOnly && <button onClick={downloadTemplate} className="btn-secondary flex items-center gap-2" data-testid="download-template-btn"><FileXls size={16} /> Template</button>}
          <button onClick={exportXlsx} className="btn-secondary flex items-center gap-2" data-testid="export-btn"><DownloadSimple size={16} /> Export</button>
          {!readOnly && <button onClick={() => { setImportOpen(true); setImportFile(null); setImportResult(null); }} className="btn-secondary flex items-center gap-2" data-testid="import-btn"><UploadSimple size={16} /> Import</button>}
          {!readOnly && <button onClick={openCreate} className="btn-primary flex items-center gap-2" data-testid="create-btn"><Plus size={16} weight="bold" /> New</button>}
        </div>
      </div>

      <div className="relative max-w-md">
        <MagnifyingGlass size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} className="input-field w-full pl-9" data-testid="global-search-input" />
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm min-w-[1200px]">
          <thead>
            <tr className="border-b border-zinc-800 text-[10px] uppercase tracking-wider text-zinc-500">
              <th className="text-left py-3 px-3 w-12">#</th>
              {visibleColumns.map((c) => <th key={c.key} className="text-left py-3 px-3 whitespace-nowrap">{c.label}</th>)}
              {!readOnly && <th className="text-right py-3 px-3 w-24">Actions</th>}
            </tr>
            {showFilters && (
              <tr className="border-b border-zinc-800 bg-zinc-950">
                <th className="py-2 px-2"></th>
                {visibleColumns.map((c) => (
                  <th key={c.key} className="py-2 px-2">
                    {c.filter === false ? null : c.filter === 'select' ? (
                      <select value={colFilters[c.key] || ''} onChange={(e) => setColFilters({ ...colFilters, [c.key]: e.target.value })} className="input-field w-full text-xs" data-testid={`col-filter-${c.key}`}>
                        <option value="">All</option>
                        {(c.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
                      </select>
                    ) : (
                      <input type="text" value={colFilters[c.key] || ''} onChange={(e) => setColFilters({ ...colFilters, [c.key]: e.target.value })} placeholder="filter" className="input-field w-full text-xs" data-testid={`col-filter-${c.key}`} />
                    )}
                  </th>
                ))}
                {!readOnly && <th></th>}
              </tr>
            )}
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={visibleColumns.length + 2} className="py-12 text-center text-zinc-500 text-xs">Loading…</td></tr>
            ) : visibleRows.length === 0 ? (
              <tr><td colSpan={visibleColumns.length + 2} className="py-12 text-center text-zinc-500 text-xs">No records. {readOnly ? '' : 'Click New to add one.'}</td></tr>
            ) : visibleRows.map((r, idx) => (
              <tr key={r[idKey] || `${skip}-${idx}`} className="border-b border-zinc-800 hover:bg-zinc-900" data-testid={`row-${r[idKey] || idx}`}>
                <td className="py-2 px-3 font-mono text-xs text-zinc-500">{skip + idx + 1}</td>
                {visibleColumns.map((c) => (
                  <td key={c.key} className="py-2 px-3 text-xs whitespace-nowrap max-w-[260px] overflow-hidden text-ellipsis">
                    {renderCell(r, c)}
                  </td>
                ))}
                {!readOnly && (
                  <td className="py-2 px-3 text-right">
                    <button onClick={() => openEdit(r)} className="p-1.5 text-zinc-400 hover:text-yellow-400" data-testid={`edit-${r[idKey]}`}><Pencil size={14} /></button>
                    <button onClick={() => del(r[idKey])} className="p-1.5 text-zinc-400 hover:text-red-400" data-testid={`delete-${r[idKey]}`}><Trash size={14} /></button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        <Pagination skip={skip} limit={limit} total={total} onChange={({ skip: s }) => setSkip(s)} />
      </div>

      {/* Add/Edit modal */}
      <Modal isOpen={modalOpen} onClose={() => setModalOpen(false)} title={editing ? `Edit: ${editing[idKey]}` : `New ${title}`} size="xl">
        <form onSubmit={save} data-testid="record-form">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {formColumns.map((c) => (
              <FormField key={c.key}
                column={c}
                value={form[c.key]}
                form={form}
                editing={!!editing}
                linkedOptions={c.type === 'linked'
                  ? (typeof c.linkedFilter === 'function'
                    ? c.linkedFilter(form, linkedCache[c.linkedResource] || [])
                    : (linkedCache[c.linkedResource] || []))
                  : []}
                fileRef={(el) => { fileRefs.current[c.key] = el; }}
                onChange={(v) => onFieldChange(c.key, v, c)}
                onUpload={(e) => uploadFile(c.key, e)}
              />
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-6 pt-4 border-t border-zinc-800">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary" data-testid="save-btn">{saving ? 'Saving…' : 'Save'}</button>
          </div>
        </form>
      </Modal>

      {/* Import modal */}
      <Modal isOpen={importOpen} onClose={() => setImportOpen(false)} title={`Import ${title} from Excel`} size="md">
        <div className="space-y-4" data-testid="import-modal">
          <div>
            <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">Select .xlsx file</label>
            <input type="file" accept=".xlsx" onChange={(e) => { setImportFile(e.target.files?.[0] || null); setImportResult(null); }} className="input-field w-full" data-testid="import-file-input" />
            <p className="text-[10px] text-zinc-500 mt-1">Header row must match canonical column names from the template. Existing <code>{idKey}</code> values will be updated; new ones inserted.</p>
          </div>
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

function renderCell(row, col) {
  const v = row[col.key];
  if (v === null || v === undefined || v === '') return <span className="text-zinc-600">-</span>;
  if (col.type === 'file' && typeof v === 'string' && v.startsWith('http')) {
    return <a href={v} target="_blank" rel="noreferrer" className="text-yellow-400 hover:underline inline-flex items-center gap-1"><Paperclip size={12} /> {row[`${col.key}_name`] || 'View'}</a>;
  }
  if (col.type === 'date') return <span className="font-mono">{String(v).slice(0, 10)}</span>;
  if (col.statusColors) {
    const c = col.statusColors[v] || 'zinc';
    const cls = c === 'green' ? 'bg-green-500/10 text-green-400 border-green-500' :
                c === 'red' ? 'bg-red-500/10 text-red-400 border-red-500' :
                c === 'blue' ? 'bg-blue-500/10 text-blue-400 border-blue-500' :
                c === 'yellow' ? 'bg-yellow-500/10 text-yellow-400 border-yellow-500' :
                c === 'purple' ? 'bg-purple-500/10 text-purple-400 border-purple-500' :
                'bg-zinc-800 text-zinc-400 border-zinc-700';
    return <span className={`px-2 py-0.5 text-[10px] uppercase tracking-wider border ${cls}`}>{String(v)}</span>;
  }
  if (col.isId) return <span className="font-mono text-yellow-400">{String(v)}</span>;
  if (col.type === 'number') return <span className="font-mono">{Number(v).toLocaleString()}</span>;
  if (col.type === 'boolean') return <span className="font-mono">{v ? 'Yes' : 'No'}</span>;
  return <span className="text-zinc-300">{String(v)}</span>;
}

function FormField({ column: c, value, form, editing, linkedOptions, fileRef, onChange, onUpload }) {
  const v = value ?? '';
  const baseLabel = (
    <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">
      {c.label}{c.required && <span className="text-red-400"> *</span>}
    </label>
  );
  if (c.type === 'computed') {
    return (
      <div>
        {baseLabel}
        <input type="text" value={v} readOnly className="input-field w-full bg-zinc-900/50 text-zinc-400" data-testid={`field-${c.key}`} />
        <p className="text-[10px] text-zinc-500 mt-1 italic">Auto-calculated</p>
      </div>
    );
  }
  if (c.type === 'textarea') {
    return (
      <div className="md:col-span-2">
        {baseLabel}
        <textarea value={v} onChange={(e) => onChange(e.target.value)} className="input-field w-full" rows={3} data-testid={`field-${c.key}`} />
      </div>
    );
  }
  if (c.type === 'file') {
    return (
      <div className="md:col-span-2">
        {baseLabel}
        <div className="flex items-center gap-2">
          <input type="text" value={v} onChange={(e) => onChange(e.target.value)} className="input-field flex-1" data-testid={`field-${c.key}`} />
          <input type="file" ref={fileRef} onChange={onUpload} className="hidden" data-testid={`file-input-${c.key}`} />
          <button type="button" onClick={(e) => { e.preventDefault(); const fi = e.currentTarget.parentElement.querySelector(`input[type="file"]`); if (fi) fi.click(); }} className="btn-secondary text-xs flex items-center gap-1" data-testid={`upload-${c.key}`}>
            <UploadSimple size={14} /> Upload
          </button>
          {v && typeof v === 'string' && v.startsWith('http') && (
            <a href={v} target="_blank" rel="noreferrer" className="btn-secondary text-xs">View</a>
          )}
        </div>
      </div>
    );
  }
  if (c.type === 'date') {
    return (
      <div>
        {baseLabel}
        <input type="date" value={String(v).slice(0, 10)} onChange={(e) => onChange(e.target.value)} className="input-field w-full" required={c.required} data-testid={`field-${c.key}`} />
      </div>
    );
  }
  if (c.type === 'number') {
    return (
      <div>
        {baseLabel}
        <input type="number" step="any" value={v === null ? '' : v} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} className="input-field w-full" required={c.required} data-testid={`field-${c.key}`} />
      </div>
    );
  }
  if (c.type === 'boolean') {
    return (
      <div>
        {baseLabel}
        <select value={v === true ? 'true' : v === false ? 'false' : ''} onChange={(e) => onChange(e.target.value === '' ? null : e.target.value === 'true')} className="input-field w-full" data-testid={`field-${c.key}`}>
          <option value="">—</option>
          <option value="true">Yes</option>
          <option value="false">No</option>
        </select>
      </div>
    );
  }
  if (c.type === 'select') {
    return (
      <div>
        {baseLabel}
        <select value={v} onChange={(e) => onChange(e.target.value)} className="input-field w-full" required={c.required} data-testid={`field-${c.key}`}>
          <option value="">— Select —</option>
          {(c.options || []).map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      </div>
    );
  }
  if (c.type === 'linked') {
    return (
      <div>
        {baseLabel}
        <select value={v} onChange={(e) => onChange(e.target.value)} className="input-field w-full" required={c.required} disabled={c.unique && editing} data-testid={`field-${c.key}`}>
          <option value="">— Select —</option>
          {linkedOptions.map((opt) => {
            const idv = opt[c.linkedIdField];
            const lbl = c.linkedLabelField ? `${idv} — ${opt[c.linkedLabelField] || ''}` : idv;
            return <option key={idv} value={idv}>{lbl}</option>;
          })}
        </select>
      </div>
    );
  }
  return (
    <div>
      {baseLabel}
      <input type="text" value={v} onChange={(e) => onChange(e.target.value)} className="input-field w-full" required={c.required} disabled={c.unique && editing} data-testid={`field-${c.key}`} />
    </div>
  );
}

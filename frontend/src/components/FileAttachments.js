import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { Upload, Paperclip, Trash, Download, File as FileIcon } from '@phosphor-icons/react';

function FileAttachments({ resourceType, resourceId }) {
  const { api } = useAuth();
  const [files, setFiles] = useState([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (resourceId) loadFiles();
    // eslint-disable-next-line
  }, [resourceId]);

  const loadFiles = async () => {
    try {
      const { data } = await api.get(`/api/files/list?resource_type=${resourceType}&resource_id=${resourceId}`);
      setFiles(data);
    } catch (e) { console.error(e); }
  };

  const handleUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    if (file.size > 25 * 1024 * 1024) {
      alert('File too large (max 25MB)');
      return;
    }
    
    setUploading(true);
    const formData = new FormData();
    formData.append('file', file);
    formData.append('resource_type', resourceType);
    formData.append('resource_id', resourceId);
    
    try {
      await api.post('/api/files/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      loadFiles();
    } catch (err) {
      alert(err.response?.data?.detail || 'Upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleDownload = async (file) => {
    try {
      const response = await api.get(`/api/files/download/${file.file_id}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', file.original_filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) { alert('Download failed'); }
  };

  const handleDelete = async (file_id) => {
    if (!window.confirm('Delete this file?')) return;
    try {
      await api.delete(`/api/files/${file_id}`);
      loadFiles();
    } catch (err) { alert('Delete failed'); }
  };

  return (
    <div className="space-y-3" data-testid="file-attachments">
      <div className="flex items-center justify-between">
        <h3 className="text-xs uppercase tracking-wider text-zinc-400 flex items-center gap-2">
          <Paperclip size={14} /> Attachments ({files.length})
        </h3>
        <label className="btn-secondary cursor-pointer flex items-center gap-2 text-xs py-1.5 px-3">
          <Upload size={14} />
          {uploading ? 'Uploading...' : 'Upload'}
          <input ref={fileInputRef} type="file" onChange={handleUpload} className="hidden" disabled={uploading} data-testid="file-upload-input" />
        </label>
      </div>
      
      {files.length === 0 ? (
        <p className="text-xs text-zinc-600 py-4 text-center border border-dashed border-zinc-800">No files attached</p>
      ) : (
        <div className="space-y-1">
          {files.map((f) => (
            <div key={f.file_id} className="flex items-center gap-2 px-3 py-2 bg-zinc-900 border border-zinc-800 hover:border-yellow-400/40">
              <FileIcon size={16} className="text-zinc-500" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-mono truncate">{f.original_filename}</p>
                <p className="text-[10px] text-zinc-600">{(f.size / 1024).toFixed(1)} KB • {f.uploaded_by}</p>
              </div>
              <button onClick={() => handleDownload(f)} className="p-1 text-zinc-400 hover:text-yellow-400" data-testid={`download-file-${f.file_id}`}>
                <Download size={14} />
              </button>
              <button onClick={() => handleDelete(f.file_id)} className="p-1 text-zinc-400 hover:text-red-400">
                <Trash size={14} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default FileAttachments;

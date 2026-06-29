import React from 'react';

export function FormField({ label, children, required }) {
  return (
    <div>
      <label className="block text-xs uppercase tracking-wider text-zinc-400 mb-2">
        {label} {required && <span className="text-red-400">*</span>}
      </label>
      {children}
    </div>
  );
}

export function TextInput({ value, onChange, placeholder, type = 'text', required, ...rest }) {
  return (
    <input
      type={type}
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      required={required}
      className="input-field w-full"
      {...rest}
    />
  );
}

export function NumberInput({ value, onChange, placeholder, step = '1', ...rest }) {
  return (
    <input
      type="number"
      step={step}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
      placeholder={placeholder}
      className="input-field w-full"
      {...rest}
    />
  );
}

export function Select({ value, onChange, options, placeholder, ...rest }) {
  return (
    <select
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      className="input-field w-full appearance-none cursor-pointer"
      {...rest}
    >
      <option value="">{placeholder || '-- Select --'}</option>
      {options?.map((opt) => (
        <option key={opt.value || opt} value={opt.value || opt}>
          {opt.label || opt}
        </option>
      ))}
    </select>
  );
}

export function TextArea({ value, onChange, placeholder, rows = 3, ...rest }) {
  return (
    <textarea
      value={value || ''}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      className="input-field w-full"
      {...rest}
    />
  );
}

export function FormActions({ onCancel, submitLabel = 'Save', loading }) {
  return (
    <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-800 mt-6">
      <button type="button" onClick={onCancel} className="btn-secondary" data-testid="form-cancel-btn">
        Cancel
      </button>
      <button type="submit" className="btn-primary" disabled={loading} data-testid="form-submit-btn">
        {loading ? 'Saving...' : submitLabel}
      </button>
    </div>
  );
}

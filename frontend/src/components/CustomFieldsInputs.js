import React from 'react';
import { useCustomFields } from '../contexts/CustomFieldsContext';
import { FormField, TextInput, NumberInput, TextArea, Select } from './FormFields';

/**
 * Renders dynamic custom-field inputs for a resource_type into the form grid.
 * Props: resourceType, form, setForm
 */
export default function CustomFieldsInputs({ resourceType, form, setForm }) {
  const { fields } = useCustomFields(resourceType);
  if (!fields || fields.length === 0) return null;

  const handleChange = (name, v) => setForm({ ...form, [name]: v });

  return (
    <>
      {fields.map((f) => {
        const v = form[f.field_name] ?? f.default_value ?? '';
        let input;
        switch (f.field_type) {
          case 'number':
            input = <NumberInput value={v} onChange={(val) => handleChange(f.field_name, val)} />;
            break;
          case 'textarea':
            input = <TextArea value={v} onChange={(val) => handleChange(f.field_name, val)} />;
            break;
          case 'date':
            input = <TextInput type="date" value={(v || '').toString().slice(0, 10)} onChange={(val) => handleChange(f.field_name, val)} />;
            break;
          case 'select':
            input = <Select value={v} onChange={(val) => handleChange(f.field_name, val)} options={f.options || []} />;
            break;
          case 'checkbox':
            input = (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!v} onChange={(e) => handleChange(f.field_name, e.target.checked)} className="accent-yellow-400" />
                <span className="text-xs text-zinc-400">{f.help_text || f.field_label}</span>
              </label>
            );
            break;
          case 'url':
            input = <TextInput type="url" value={v} onChange={(val) => handleChange(f.field_name, val)} />;
            break;
          default:
            input = <TextInput value={v} onChange={(val) => handleChange(f.field_name, val)} />;
        }
        return (
          <FormField key={f.field_name} label={f.field_label} required={f.required}>
            {input}
            {f.help_text && f.field_type !== 'checkbox' && (
              <p className="text-[10px] text-zinc-500 mt-1">{f.help_text}</p>
            )}
          </FormField>
        );
      })}
    </>
  );
}

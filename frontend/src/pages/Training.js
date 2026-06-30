import React from 'react';
import DataModule from '../components/DataModule';

const config = {
  resource: 'training',
  reportsResource: 'training',
  idKey: 'certificate_number',
  title: 'Training Plan',
  columns: [
    { key: 'certificate_number', label: 'Certificate Number', required: true, unique: true, isId: true, filter: 'text' },
    { key: 'employee_id', label: 'Employee ID', required: true, type: 'linked',
      linkedResource: 'employees', linkedIdField: 'employee_id', linkedLabelField: 'first_name',
      autoFill: { first_name: 'first_name_tmp', last_name: 'last_name_tmp', job_title: 'job_title', email: 'employee_email' },
      filter: 'text' },
    { key: 'full_name', label: 'Full Name', type: 'computed', filter: 'text',
      computeFn: (f) => `${f.first_name_tmp || ''} ${f.last_name_tmp || ''}`.trim() || f.full_name || '' },
    { key: 'job_title', label: 'Job Title', filter: 'text' },
    { key: 'training_name', label: 'Training Name', required: true, filter: 'text' },
    { key: 'category', label: 'Category', type: 'select',
      options: ['HSE', 'Technical', 'Compliance', 'Soft Skills', 'Leadership', 'Other'], filter: 'select' },
    { key: 'trainer_company', label: 'Trainer/Company', filter: 'text' },
    { key: 'issue_date', label: 'Issue Date', type: 'date', filter: 'date' },
    { key: 'expiry_date', label: 'Expiry Date', type: 'date', filter: 'date' },
    { key: 'duration_hours', label: 'Duration Hours', type: 'number', filter: 'text' },
    { key: 'score', label: 'Score', type: 'number', filter: 'text' },
    { key: 'certificate_file', label: 'Certificate File', type: 'file' },
    { key: 'comments', label: 'Comments', type: 'textarea' },
    { key: 'employee_email', label: 'Employee Email', hidden: true, formHidden: true },
    { key: 'training_date', label: 'Training Date', type: 'date', hidden: true, formHidden: true },
  ],
  beforeSave: (form) => {
    const out = { ...form };
    if (!out.training_date) out.training_date = out.issue_date || new Date().toISOString().slice(0, 10);
    if (!out.employee_email) out.employee_email = 'unknown@local';
    return out;
  },
};

export default function Training() { return <DataModule config={config} />; }

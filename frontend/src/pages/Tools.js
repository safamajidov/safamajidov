import React from 'react';
import DataModule from '../components/DataModule';

// Auto-calc: Next Calibration Date = Last Calibration Date + Calibration Interval (Months)
function addMonths(dateStr, months) {
  if (!dateStr || months === '' || months === null || months === undefined) return '';
  const n = Number(months);
  if (!Number.isFinite(n)) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return '';
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 10);
}

const config = {
  resource: 'tools',
  reportsResource: 'tools',
  idKey: 'tool_id',
  title: 'Tools',
  columns: [
    { key: 'tool_id', label: 'Tool ID', required: true, unique: true, isId: true, filter: 'text' },
    { key: 'tool_name', label: 'Tool Name', required: true, filter: 'text' },
    { key: 'category', label: 'Category', filter: 'text' },
    { key: 'location', label: 'Location', filter: 'text' },
    { key: 'serial_number', label: 'Serial Number', filter: 'text' },
    { key: 'responsible_person', label: 'Responsible Person', type: 'linked',
      linkedResource: 'employees', linkedIdField: 'employee_id', linkedLabelField: 'first_name', filter: 'text' },
    { key: 'condition', label: 'Condition', type: 'select',
      options: ['New', 'Good', 'Fair', 'Damaged', 'Lost'],
      statusColors: { New: 'green', Good: 'green', Fair: 'yellow', Damaged: 'red', Lost: 'red' }, filter: 'select' },
    { key: 'calibration_required', label: 'Calibration Required (Y/N)', type: 'boolean', filter: 'text' },
    { key: 'calibration_interval_months', label: 'Calibration Interval (Months)', type: 'number', filter: 'text' },
    { key: 'last_calibration_date', label: 'Last Calibration Date', type: 'date', filter: 'date' },
    { key: 'next_calibration_date', label: 'Next Calibration Date', type: 'computed', filter: 'date',
      computeFn: (f) => addMonths(f.last_calibration_date, f.calibration_interval_months) },
    { key: 'calibration_vendor', label: 'Calibration Vendor', filter: 'text' },
    { key: 'department', label: 'Department', filter: 'text' },
    { key: 'project', label: 'Project', type: 'linked',
      linkedResource: 'projects', linkedIdField: 'project_wbs', linkedLabelField: 'project_name', filter: 'text' },
    { key: 'certificate_scan_file', label: 'Certificate Scan File', type: 'file' },
    { key: 'handover_to', label: 'Handover To', type: 'linked',
      linkedResource: 'employees', linkedIdField: 'employee_id', linkedLabelField: 'first_name', filter: 'text' },
    { key: 'record_status', label: 'Record Status', type: 'select', default: 'Active',
      options: ['Active', 'Retired', 'Lost', 'Under Repair'],
      statusColors: { Active: 'green', Retired: 'zinc', Lost: 'red', 'Under Repair': 'yellow' }, filter: 'select' },
    { key: 'created_at', label: 'Created At', type: 'date', filter: 'date', formHidden: true },
    { key: 'updated_at', label: 'Updated At', type: 'date', filter: 'date', formHidden: true },
  ],
};

export default function Tools() { return <DataModule config={config} />; }

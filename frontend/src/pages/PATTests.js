import React from 'react';
import DataModule from '../components/DataModule';

// Auto-calc: Re-Test Due Date = Test Date + Re-Test Interval (Months)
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
  resource: 'pat-tests',
  reportsResource: 'pat-tests',
  idKey: 'equipment_id',
  title: 'PAT Test',
  columns: [
    { key: 'equipment_id', label: 'Equipment ID', required: true, unique: true, isId: true, filter: 'text' },
    { key: 'pat_id', label: 'PAT ID', filter: 'text' },
    { key: 'equipment_name', label: 'Equipment Name', required: true, filter: 'text' },
    { key: 'location', label: 'Location', filter: 'text' },
    { key: 'owner', label: 'Owner', filter: 'text' },
    { key: 'test_date', label: 'Test Date', type: 'date', required: true, filter: 'date' },
    { key: 're_test_interval_months', label: 'Re-Test Interval (Months)', type: 'number', default: 12, filter: 'text' },
    { key: 're_test_due_date', label: 'Re-Test Due Date', type: 'computed', filter: 'date',
      computeFn: (f) => addMonths(f.test_date, f.re_test_interval_months) },
    { key: 'test_methodology', label: 'Test Methodology', filter: 'text' },
    { key: 'tester_model', label: 'Tester Model', filter: 'text' },
    { key: 'tester_calibration_due_date', label: 'Tester Calibration Due Date', type: 'date', filter: 'date' },
    { key: 'test_engineer', label: 'Test Engineer', type: 'linked',
      linkedResource: 'employees', linkedIdField: 'employee_id', linkedLabelField: 'first_name', filter: 'text' },
    { key: 'certificate_scan_file', label: 'Certificate Scan File', type: 'file' },
    { key: 'comments', label: 'Comments', type: 'textarea' },
  ],
};

export default function PATTests() { return <DataModule config={config} />; }

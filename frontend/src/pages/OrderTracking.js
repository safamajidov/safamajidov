import React from 'react';
import DataModule from '../components/DataModule';

const config = {
  resource: 'order-tracking',
  reportsResource: 'order-tracking',
  idKey: 'msr_number',
  title: 'Order Tracking',
  columns: [
    { key: 'msr_title', label: 'MSR Title', required: true, filter: 'text' },
    { key: 'msr_number', label: 'MSR Number', isId: true, unique: true, filter: 'text' },
    { key: 'msr_date', label: 'MSR Created Date', type: 'date', filter: 'date' },
    { key: 'requested_by', label: 'Created By', type: 'linked',
      linkedResource: 'employees', linkedIdField: 'employee_id', linkedLabelField: 'first_name', filter: 'text' },
    { key: 'pr_number', label: 'MSR PR Number', filter: 'text' },
    { key: 'pr_date', label: 'PR Created Date', type: 'date', filter: 'date' },
    { key: 'po_number', label: 'PO Number', filter: 'text' },
    { key: 'po_date', label: 'PO Created Date', type: 'date', filter: 'date' },
    { key: 'cost', label: 'Cost', type: 'number', filter: 'text' },
    { key: 'order_status', label: 'Order Status', type: 'select', default: 'MSR',
      options: ['MSR', 'PR', 'PO', 'Shipped', 'Delivered', 'Cancelled'],
      statusColors: { MSR: 'blue', PR: 'yellow', PO: 'purple', Shipped: 'yellow', Delivered: 'green', Cancelled: 'red' },
      filter: 'select' },
    { key: 'mail_attachment', label: 'Mail Attachment', type: 'file' },
    { key: 'comments', label: 'Comments', type: 'textarea' },
    { key: 'quantity', label: 'Quantity', type: 'number', hidden: true, formHidden: true, default: 1 },
  ],
};

export default function OrderTracking() { return <DataModule config={config} />; }

import React from 'react';
import DataModule from '../components/DataModule';

const config = {
  resource: 'assets',
  reportsResource: 'assets',
  idKey: 'asset_id',
  title: 'Assets',
  columns: [
    { key: 'asset_id', label: 'Asset ID', required: true, unique: true, isId: true, filter: 'text' },
    { key: 'parent_asset_id', label: 'Parent Asset ID', type: 'linked',
      linkedResource: 'assets', linkedIdField: 'asset_id', linkedLabelField: 'description', filter: 'text' },
    { key: 'asset_sub_type_id', label: 'Asset Sub Type ID', filter: 'text' },
    { key: 'part_number', label: 'Part Number', filter: 'text' },
    { key: 'serial_number', label: 'Serial Number', filter: 'text' },
    { key: 'description', label: 'Brief Description', required: true, filter: 'text' },
    { key: 'manufacturer', label: 'Manufacturer', filter: 'text' },
    { key: 'model', label: 'Model', filter: 'text' },
    { key: 'area_location_service', label: 'Area/Location/Service', filter: 'text' },
    { key: 'category', label: 'Category', required: true, type: 'select',
      options: ['Mechanical', 'Electrical', 'Instrumentation', 'Structural', 'HVAC', 'Other'], filter: 'select' },
    { key: 'criticality', label: 'Criticality', required: true, type: 'select',
      options: ['Critical', 'High', 'Medium', 'Low'],
      statusColors: { Critical: 'red', High: 'yellow', Medium: 'blue', Low: 'green' }, filter: 'select' },
    { key: 'status', label: 'Status', required: true, type: 'select', default: 'Operational',
      options: ['Operational', 'Down', 'Under Maintenance', 'Decommissioned'],
      statusColors: { Operational: 'green', Down: 'red', 'Under Maintenance': 'yellow', Decommissioned: 'zinc' }, filter: 'select' },
    { key: 'asset_image_path', label: 'Asset Image Path', type: 'file' },
    { key: 'document_file', label: 'Document File', type: 'file' },
    { key: 'cost', label: 'Cost', type: 'number', filter: 'text' },
  ],
};

export default function Assets() { return <DataModule config={config} />; }

import React from 'react';
import DataModule from '../components/DataModule';

const config = {
  resource: 'projects',
  reportsResource: 'projects',
  idKey: 'project_wbs',
  title: 'Project Info',
  columns: [
    { key: 'project_wbs', label: 'Project WBS', required: true, unique: true, isId: true, filter: 'text' },
    { key: 'project_name', label: 'Project Name', required: true, filter: 'text' },
    { key: 'client', label: 'Client', filter: 'text' },
    { key: 'location', label: 'Location', filter: 'text' },
    { key: 'start_date', label: 'Start Date', type: 'date', filter: 'date' },
    { key: 'end_date', label: 'End Date', type: 'date', filter: 'date' },
    { key: 'project_status', label: 'Project Status', type: 'select', default: 'Active',
      options: ['Active', 'On Hold', 'Completed', 'Cancelled', 'Planning'],
      statusColors: { Active: 'green', Completed: 'blue', 'On Hold': 'yellow', Cancelled: 'red', Planning: 'purple' },
      filter: 'select' },
    { key: 'project_manager', label: 'Project Manager', filter: 'text' },
    { key: 'description', label: 'Description', type: 'textarea' },
    { key: 'document_folder_path', label: 'Document Folder Path', type: 'file' },
  ],
};

export default function ProjectInfo() { return <DataModule config={config} />; }

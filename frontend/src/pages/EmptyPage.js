import React from 'react';

export default function EmptyPage({ title }) {
  return (
    <div className="space-y-4" data-testid={`page-${title.toLowerCase().replace(/\s+/g, '-')}`}>
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <div className="card p-12 text-center">
        <p className="text-sm uppercase tracking-wider text-zinc-500">Foundation Ready · Module page will be built next</p>
        <p className="text-xs text-zinc-600 mt-3 font-mono">Backend collection + API endpoints already provisioned for this module</p>
      </div>
    </div>
  );
}

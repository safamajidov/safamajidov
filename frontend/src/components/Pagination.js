import React from 'react';
import { CaretLeft, CaretRight, CaretDoubleLeft, CaretDoubleRight } from '@phosphor-icons/react';

/**
 * Pagination footer. Props:
 *  - skip, limit, total, onChange({skip})
 */
export default function Pagination({ skip = 0, limit = 25, total = 0, onChange }) {
  const page = Math.floor(skip / limit) + 1;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const go = (newPage) => {
    const p = Math.max(1, Math.min(totalPages, newPage));
    onChange?.({ skip: (p - 1) * limit });
  };
  if (total <= limit) {
    return (
      <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-800 text-xs text-zinc-500" data-testid="pagination-footer">
        <span>Showing all {total} items</span>
      </div>
    );
  }
  return (
    <div className="flex items-center justify-between px-4 py-3 border-t border-zinc-800 text-xs" data-testid="pagination-footer">
      <span className="text-zinc-500 font-mono">
        {skip + 1}–{Math.min(skip + limit, total)} of {total}
      </span>
      <div className="flex items-center gap-1">
        <button onClick={() => go(1)} disabled={page === 1} className="p-1.5 text-zinc-400 hover:text-yellow-400 disabled:opacity-30" data-testid="pagination-first">
          <CaretDoubleLeft size={14} />
        </button>
        <button onClick={() => go(page - 1)} disabled={page === 1} className="p-1.5 text-zinc-400 hover:text-yellow-400 disabled:opacity-30" data-testid="pagination-prev">
          <CaretLeft size={14} />
        </button>
        <span className="px-2 text-zinc-300 font-mono" data-testid="pagination-page">{page} / {totalPages}</span>
        <button onClick={() => go(page + 1)} disabled={page === totalPages} className="p-1.5 text-zinc-400 hover:text-yellow-400 disabled:opacity-30" data-testid="pagination-next">
          <CaretRight size={14} />
        </button>
        <button onClick={() => go(totalPages)} disabled={page === totalPages} className="p-1.5 text-zinc-400 hover:text-yellow-400 disabled:opacity-30" data-testid="pagination-last">
          <CaretDoubleRight size={14} />
        </button>
      </div>
    </div>
  );
}

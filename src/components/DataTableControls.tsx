'use client';

import React from 'react';
import { Search, X } from 'lucide-react';

export function TableTopControls({
  perPage,
  onPerPageChange,
  search,
  onSearchChange,
}: {
  perPage: number;
  onPerPageChange: (n: number) => void;
  search: string;
  onSearchChange: (s: string) => void;
}) {
  return (
    <div className="table-controls">
      <div>
        Show{' '}
        <select
          className="select-ctrl"
          value={perPage}
          onChange={(e) => onPerPageChange(Number(e.target.value))}
          aria-label="Entries per page"
        >
          <option value={5}>5</option>
          <option value={10}>10</option>
          <option value={25}>25</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </select>{' '}
        entries
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <label htmlFor="table-search">Search:</label>
        <div className="search-ctrl-wrap">
          <Search size={14} className="search-ctrl-icon" aria-hidden="true" />
          <input
            id="table-search"
            type="text"
            className="input-ctrl search-ctrl-input"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Filter records..."
          />
          {search && (
            <button
              type="button"
              className="search-ctrl-clear"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
            >
              <X size={11} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function TablePagination({
  total,
  page,
  perPage,
  onPageChange,
}: {
  total: number;
  page: number;
  perPage: number;
  onPageChange: (p: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const start = total === 0 ? 0 : (page - 1) * perPage + 1;
  const end = Math.min(total, page * perPage);

  return (
    <div className="table-footer">
      <div>
        Showing {start} to {end} of {total} entries
      </div>
      <div className="pagination">
        <button
          type="button"
          className="page-btn"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          Previous
        </button>
        {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((p) => (
          <button
            key={p}
            type="button"
            className={`page-btn ${p === page ? 'active' : ''}`}
            onClick={() => onPageChange(p)}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          className="page-btn"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

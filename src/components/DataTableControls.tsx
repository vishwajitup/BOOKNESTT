'use client';

import React, { useId } from 'react';
import { LayoutGrid, Search, Table2, X } from 'lucide-react';

export function TableTopControls({
  perPage,
  onPerPageChange,
  search,
  onSearchChange,
  viewMode,
  onViewModeChange,
  searchPlaceholder = 'Filter records...',
  extraSlot,
}: {
  perPage: number;
  onPerPageChange: (n: number) => void;
  search: string;
  onSearchChange: (s: string) => void;
  viewMode?: 'table' | 'cards';
  onViewModeChange?: (mode: 'table' | 'cards') => void;
  searchPlaceholder?: string;
  extraSlot?: React.ReactNode;
}) {
  const searchId = useId();

  return (
    <div className="table-controls">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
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

        {viewMode && onViewModeChange && (
          <div className="view-mode-switch" role="group" aria-label="Layout view mode">
            <button
              type="button"
              className={`view-mode-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => onViewModeChange('table')}
              title="Table View"
            >
              <Table2 size={14} />
              <span>Table</span>
            </button>
            <button
              type="button"
              className={`view-mode-btn ${viewMode === 'cards' ? 'active' : ''}`}
              onClick={() => onViewModeChange('cards')}
              title="Swipe Cards View"
            >
              <LayoutGrid size={14} />
              <span>Swipe Cards</span>
            </button>
          </div>
        )}

        {extraSlot}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <label htmlFor={searchId}>Search:</label>
        <div className="search-ctrl-wrap">
          <Search size={14} className="search-ctrl-icon" aria-hidden="true" />
          <input
            id={searchId}
            type="text"
            className="input-ctrl search-ctrl-input"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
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

function getVisiblePages(current: number, total: number): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }
  const pages: (number | 'ellipsis')[] = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(total - 1, current + 1);

  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) {
    pages.push(p);
  }
  if (right < total - 1) pages.push('ellipsis');
  pages.push(total);
  return pages;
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
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = total === 0 ? 0 : (safePage - 1) * perPage + 1;
  const end = Math.min(total, safePage * perPage);
  const visiblePages = getVisiblePages(safePage, totalPages);

  return (
    <div className="table-footer">
      <div>
        Showing {start} to {end} of {total} entries
      </div>
      <div className="pagination">
        <button
          type="button"
          className="page-btn"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          Previous
        </button>
        {visiblePages.map((item, idx) =>
          item === 'ellipsis' ? (
            <span key={`e-${idx}`} className="page-ellipsis" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              className={`page-btn ${item === safePage ? 'active' : ''}`}
              onClick={() => onPageChange(item)}
            >
              {item}
            </button>
          )
        )}
        <button
          type="button"
          className="page-btn"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}

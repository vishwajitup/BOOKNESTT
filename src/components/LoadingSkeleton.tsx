'use client';

import React from 'react';

export function DashboardSkeleton() {
  return (
    <div className="panel fade-in">
      <div className="loader-orb-banner" role="status" aria-live="polite">
        <span className="loader-orb-ring" aria-hidden="true" />
        <span>Synchronizing BookNest live catalog, circulation &amp; activity metrics...</span>
      </div>
      <div className="skeleton" style={{ height: 118, width: '100%', marginBottom: 24, borderRadius: 16 }} />
      <div className="skeleton" style={{ height: 22, width: 250, marginBottom: 14 }} />
      <div className="grid-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 112, borderRadius: 14 }} />
        ))}
      </div>
      <div className="grid-2-analytics">
        <div className="skeleton" style={{ height: 260, borderRadius: 15 }} />
        <div className="skeleton" style={{ height: 260, borderRadius: 15 }} />
      </div>
      <div className="grid-4" style={{ marginBottom: 0 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 112, borderRadius: 14 }} />
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton({
  cols = 6,
  rows = 4,
  label = 'Loading live library records...',
}: {
  cols?: number;
  rows?: number;
  label?: string;
}) {
  return (
    <div className="fade-in" style={{ padding: '6px 0' }}>
      <div className="loader-orb-banner" role="status" aria-live="polite">
        <span className="loader-orb-ring" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <div
        className="skeleton"
        style={{ height: 42, width: '100%', marginBottom: 12, borderRadius: 10 }}
      />
      {Array.from({ length: rows }).map((_, r) => (
        <div
          key={r}
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gap: 10,
            marginBottom: 10,
          }}
        >
          {Array.from({ length: cols }).map((__, c) => (
            <div key={c} className="skeleton" style={{ height: 36, borderRadius: 8 }} />
          ))}
        </div>
      ))}
    </div>
  );
}

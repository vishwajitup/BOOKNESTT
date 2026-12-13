'use client';

import React from 'react';

export function DashboardSkeleton() {
  return (
    <div className="panel fade-in">
      <div className="skeleton" style={{ height: 96, width: '100%', marginBottom: 22 }} />
      <div className="skeleton" style={{ height: 22, width: 240, marginBottom: 14 }} />
      <div className="grid-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 100 }} />
        ))}
      </div>
      <div className="grid-4" style={{ marginBottom: 0 }}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton" style={{ height: 104 }} />
        ))}
      </div>
    </div>
  );
}

export function TableSkeleton({ cols = 6, rows = 4 }: { cols?: number; rows?: number }) {
  return (
    <div className="fade-in" style={{ padding: '6px 0' }}>
      <div
        className="skeleton"
        style={{ height: 38, width: '100%', marginBottom: 10, borderRadius: 6 }}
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
            <div key={c} className="skeleton" style={{ height: 34 }} />
          ))}
        </div>
      ))}
    </div>
  );
}

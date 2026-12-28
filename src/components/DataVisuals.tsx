'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { BarChart3, PieChart } from 'lucide-react';

export interface CategoryStat {
  name: string;
  count: number;
}

export function CategoryBarChart({
  categories,
  palette,
}: {
  categories: CategoryStat[];
  palette: Record<string, { fg: string; bg: string }>;
}) {
  const [hoveredCat, setHoveredCat] = useState<string | null>(null);
  const totalCopies = useMemo(
    () => categories.reduce((sum, c) => sum + c.count, 0),
    [categories]
  );
  const maxCount = useMemo(
    () => Math.max(1, ...categories.map((c) => c.count)),
    [categories]
  );

  const sorted = useMemo(
    () => [...categories].sort((a, b) => b.count - a.count),
    [categories]
  );

  return (
    <div className="viz-card">
      <div className="viz-header">
        <div>
          <div className="viz-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <BarChart3 size={16} color="#0e9aa7" />
            <span>Shelf Capacity by Category</span>
          </div>
          <div className="viz-sub">
            Click any category bar to inspect matching titles in the catalog
          </div>
        </div>
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 700,
            padding: '4px 10px',
            borderRadius: 999,
            background: '#e6f7fa',
            color: '#0b6e78',
          }}
        >
          {totalCopies.toLocaleString()} available
        </span>
      </div>

      <div className="viz-bar-list">
        {sorted.map((cat) => {
          const colors = palette[cat.name] || { fg: '#0e9aa7', bg: '#e6f6f8' };
          const pctOfMax = Math.round((cat.count / maxCount) * 100);
          const pctShare = totalCopies > 0 ? Math.round((cat.count / totalCopies) * 100) : 0;
          const isHovered = hoveredCat === cat.name;

          return (
            <Link
              key={cat.name}
              href={`/donations?tab=catalog&category=${encodeURIComponent(cat.name)}`}
              className="viz-bar-row"
              onMouseEnter={() => setHoveredCat(cat.name)}
              onMouseLeave={() => setHoveredCat(null)}
              title={`${cat.name}: ${cat.count} copies (${pctShare}% share)`}
            >
              <span className="viz-bar-name" style={{ color: isHovered ? colors.fg : undefined }}>
                {cat.name}
              </span>
              <div className="viz-bar-track">
                <div
                  className="viz-bar-fill"
                  style={{
                    width: `${cat.count > 0 ? Math.max(6, pctOfMax) : 0}%`,
                    background: `linear-gradient(90deg, ${colors.fg}, #38bdf8)`,
                    opacity: hoveredCat && !isHovered ? 0.55 : 1,
                  }}
                />
              </div>
              <span className="viz-bar-count">
                {cat.count} <span style={{ fontWeight: 500, color: '#64748b' }}>({pctShare}%)</span>
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

export function AvailabilityDonut({
  totalTitles,
  totalCopies,
  availableCopies,
  issuedCopies,
  lowStockCount,
}: {
  totalTitles: number;
  totalCopies: number;
  availableCopies: number;
  issuedCopies: number;
  lowStockCount: number;
}) {
  const readyPct = totalCopies > 0 ? Math.round((availableCopies / totalCopies) * 100) : 0;
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - readyPct / 100);

  return (
    <div className="viz-card">
      <div className="viz-header">
        <div>
          <div className="viz-title" style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <PieChart size={16} color="#0284c7" />
            <span>Catalog Readiness Gauge</span>
          </div>
          <div className="viz-sub">Live shelf vs. issued copy ratio across {totalTitles} titles</div>
        </div>
      </div>

      <div className="donut-wrap">
        <div className="donut-svg-box">
          <svg width="148" height="148" viewBox="0 0 148 148" aria-label={`${readyPct}% copies available`}>
            <defs>
              <linearGradient id="booknestDonutGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#06b6d4" />
                <stop offset="100%" stopColor="#16a34a" />
              </linearGradient>
            </defs>
            <circle
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke="#e2e8f0"
              strokeWidth="14"
            />
            <circle
              cx="74"
              cy="74"
              r={radius}
              fill="none"
              stroke="url(#booknestDonutGrad)"
              strokeWidth="14"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={strokeDashoffset}
              transform="rotate(-90 74 74)"
              style={{ transition: 'stroke-dashoffset 0.8s cubic-bezier(0.16, 1, 0.3, 1)' }}
            />
          </svg>
          <div className="donut-center-text">
            <div className="donut-center-val">{readyPct}%</div>
            <div className="donut-center-lbl">Ready</div>
          </div>
        </div>

        <div className="donut-stats-col">
          <div className="donut-stat-item">
            <span style={{ color: '#475569', fontWeight: 600 }}>Available Copies</span>
            <strong style={{ color: '#15803d' }}>{availableCopies.toLocaleString()}</strong>
          </div>
          <div className="donut-stat-item">
            <span style={{ color: '#475569', fontWeight: 600 }}>Issued / Out</span>
            <strong style={{ color: '#0284c7' }}>{issuedCopies.toLocaleString()}</strong>
          </div>
          <div className="donut-stat-item">
            <span style={{ color: '#475569', fontWeight: 600 }}>Total Inventory</span>
            <strong style={{ color: '#0f2744' }}>{totalCopies.toLocaleString()}</strong>
          </div>
          <div className="donut-stat-item">
            <span style={{ color: '#475569', fontWeight: 600 }}>Low Stock (≤ 1)</span>
            <strong style={{ color: lowStockCount > 0 ? '#d97706' : '#15803d' }}>
              {lowStockCount}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}

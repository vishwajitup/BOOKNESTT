'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Book,
  Users,
  BookPlus,
  ListChecks,
  ArrowLeftRight,
  Search,
  RefreshCw,
  ArrowUpRight,
  RotateCw,
} from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { DashboardSkeleton } from './LoadingSkeleton';
import AnimatedNumber from './AnimatedNumber';
import { useToast } from './ToastProvider';

const CAT_COLORS: Record<string, { fg: string; bg: string }> = {
  Textbooks: { fg: '#0284c7', bg: '#e0f2fe' },
  'Science & Tech': { fg: '#0e9aa7', bg: '#e6f6f8' },
  Fiction: { fg: '#7c3aed', bg: '#f3e8ff' },
  Reference: { fg: '#d97706', bg: '#fef3c7' },
  "Children's": { fg: '#16a34a', bg: '#dcfce7' },
  'Competitive Exams': { fg: '#dc2626', bg: '#fee2e2' },
  Humanities: { fg: '#4f46e5', bg: '#e0e7ff' },
  Biographies: { fg: '#0f766e', bg: '#ccfbf1' },
};

interface DashboardData {
  categories: { name: string; count: number }[];
  kpis: {
    totalDonors: number;
    donatedToday: number;
    activeBorrowings: number;
    completedExchanges: number;
  };
}

export default function DashboardClient({ user }: { user: SessionUser }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const toast = useToast();

  const fetchDashboard = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      setLoadErr('');
      try {
        const res = await fetch('/api/dashboard');
        const d = await res.json();
        if (!res.ok || !Array.isArray(d?.categories)) {
          throw new Error(d?.error || 'Unable to load dashboard metrics.');
        }
        setData(d);
        if (isManual) toast.info('Dashboard metrics refreshed.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load dashboard metrics.';
        setLoadErr(msg);
        if (isManual) toast.error(msg);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchDashboard(false);
  }, [fetchDashboard]);

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (!data) {
    return (
      <div className="panel fade-in">
        <div className="alert-err">{loadErr || 'Could not load dashboard metrics.'}</div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            setLoading(true);
            fetchDashboard(true);
          }}
        >
          <RotateCw size={15} /> Retry
        </button>
      </div>
    );
  }

  const kpiCards = [
    {
      value: data.kpis.totalDonors,
      label: 'Total Donors',
      sub: 'Registered schools & community donors',
      bg: '#e0f2fe',
      icon: <Users size={21} color="#0284c7" />,
    },
    {
      value: data.kpis.donatedToday,
      label: 'Books Donated Today',
      sub: 'New copies logged into inventory',
      bg: '#fee2e2',
      icon: <BookPlus size={21} color="#dc2626" />,
    },
    {
      value: data.kpis.activeBorrowings,
      label: 'Active Borrowings',
      sub: 'Books currently issued or overdue',
      bg: '#f1f5f9',
      icon: <ListChecks size={21} color="#132a46" />,
    },
    {
      value: data.kpis.completedExchanges,
      label: 'Completed Exchanges',
      sub: 'Verified peer-to-peer book swaps',
      bg: '#dcfce7',
      icon: <ArrowLeftRight size={21} color="#16a34a" />,
    },
  ];

  return (
    <div className="panel fade-in">
      <div className="hero-banner">
        <div className="hero-banner-left">
          <div className="hero-logo-box">
            <img src="/booknest-logo.png" alt="BookNest Logo" />
          </div>
          <div>
            <h1>Welcome back to BookNest, {user.name}!</h1>
            <p>
              Digital Public Library &amp; Book Exchange System — Community &amp; School Hub
            </p>
          </div>
        </div>
        <div className="hero-actions">
          <Link href="/donations?tab=catalog" className="hero-btn hero-btn-solid">
            <Search size={15} /> Browse Catalog
          </Link>
          <Link href="/borrow" className="hero-btn">
            <ListChecks size={15} /> Borrow / Return
          </Link>
          <Link href="/exchanges" className="hero-btn">
            <RefreshCw size={15} /> Book Exchanges
          </Link>
          <button
            type="button"
            className="hero-btn"
            onClick={() => fetchDashboard(true)}
            disabled={refreshing}
            aria-label="Refresh dashboard counts"
          >
            <RotateCw size={15} className={refreshing ? 'spin' : ''} />
            <span>{refreshing ? 'Syncing' : 'Sync'}</span>
          </button>
        </div>
      </div>

      <h2 className="sec-title">
        <span>Available Books per Category</span>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: '#64748b' }}>
          Click any category to filter catalog
        </span>
      </h2>
      <div className="grid-4">
        {data.categories.map((cat, idx) => {
          const palette = CAT_COLORS[cat.name] || { fg: '#0e9aa7', bg: '#e6f6f8' };
          return (
            <Link
              key={cat.name}
              href={`/donations?tab=catalog&category=${encodeURIComponent(cat.name)}`}
              className="cat-card stagger-card"
              style={{
                borderTop: `3px solid ${palette.fg}`,
                ['--stagger' as string]: idx,
              }}
            >
              <div className="card-top">
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                  <div className="card-val">
                    <AnimatedNumber value={cat.count} />
                  </div>
                  <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>copies</span>
                </div>
                <div className="icon-badge" style={{ background: palette.bg }}>
                  <Book size={19} color={palette.fg} />
                </div>
              </div>
              <div className="card-lbl" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>{cat.name}</span>
                <ArrowUpRight size={14} className="cat-arrow" color={palette.fg} />
              </div>
            </Link>
          );
        })}
      </div>

      <h2 className="sec-title">Community Activity Overview</h2>
      <div className="grid-4" style={{ marginBottom: 0 }}>
        {kpiCards.map((kpi, idx) => (
          <div
            key={kpi.label}
            className="kpi-card stagger-card"
            style={{ ['--stagger' as string]: idx + 4 }}
          >
            <div className="card-top">
              <div className="card-val">
                <AnimatedNumber value={kpi.value} />
              </div>
              <div className="icon-badge" style={{ background: kpi.bg }}>
                {kpi.icon}
              </div>
            </div>
            <div className="card-lbl">{kpi.label}</div>
            <div className="kpi-sub">{kpi.sub}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

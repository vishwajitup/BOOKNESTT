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
  LayoutGrid,
  SlidersHorizontal,
  BookOpen,
  Sparkles,
} from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { DashboardSkeleton } from './LoadingSkeleton';
import AnimatedNumber from './AnimatedNumber';
import { useToast } from './ToastProvider';
import { ScrollReveal, SlideDrawer, SlidePanel, SlideTabs, SwipeDeck } from './SwipeMotion';
import { AvailabilityDonut, CategoryBarChart } from './DataVisuals';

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

interface RecentBook {
  id: number;
  title: string;
  author: string;
  category: string;
  book_condition: string;
  total_copies: number;
  available_copies: number;
  date_added: string;
}

interface DashboardData {
  categories: { name: string; count: number }[];
  kpis: {
    totalDonors: number;
    donatedToday: number;
    activeBorrowings: number;
    completedExchanges: number;
  };
  catalogSummary?: {
    totalTitles: number;
    totalCopies: number;
    availableCopies: number;
    issuedCopies: number;
    lowStockCount: number;
  };
  workflowCounts?: {
    pendingBorrows: number;
    issuedBorrows: number;
    overdueBorrows: number;
    returnedBorrows: number;
    proposedExchanges: number;
    completedExchanges: number;
    cancelledExchanges: number;
  };
  recentBooks?: RecentBook[];
}

export default function DashboardClient({ user }: { user: SessionUser }) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadErr, setLoadErr] = useState('');
  const [catView, setCatView] = useState<'deck' | 'grid'>('deck');
  const [catSlideDir, setCatSlideDir] = useState<1 | -1>(1);
  const [selectedBook, setSelectedBook] = useState<RecentBook | null>(null);
  const toast = useToast();

  const fetchDashboard = useCallback(
    async (isManual = false) => {
      if (isManual) setRefreshing(true);
      setLoadErr('');
      try {
        const res = await fetch('/api/dashboard', { cache: 'no-store' });
        const d = await res.json().catch(() => ({}));
        if (!res.ok || !Array.isArray(d?.categories)) {
          throw new Error(d?.error || 'Unable to load dashboard metrics.');
        }
        setData(d);
        if (isManual) toast.info('Dashboard metrics synced with live database.');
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
      href: user.type <= 2 ? '/donors' : '/donations',
    },
    {
      value: data.kpis.donatedToday,
      label: 'Books Donated Today',
      sub: 'New copies logged into inventory',
      bg: '#fee2e2',
      icon: <BookPlus size={21} color="#dc2626" />,
      href: '/donations',
    },
    {
      value: data.kpis.activeBorrowings,
      label: 'Active Borrowings',
      sub: 'Books currently issued or overdue',
      bg: '#f1f5f9',
      icon: <ListChecks size={21} color="#132a46" />,
      href: '/borrow',
    },
    {
      value: data.kpis.completedExchanges,
      label: 'Completed Exchanges',
      sub: 'Verified peer-to-peer book swaps',
      bg: '#dcfce7',
      icon: <ArrowLeftRight size={21} color="#16a34a" />,
      href: '/exchanges',
    },
  ];

  const totalCatCopies = data.categories.reduce((acc, c) => acc + c.count, 0);
  const wf = data.workflowCounts;
  const borrowTotal = wf
    ? wf.pendingBorrows + wf.issuedBorrows + wf.overdueBorrows + wf.returnedBorrows
    : 0;
  const recentBooks = data.recentBooks ?? [];
  const summary = data.catalogSummary;

  return (
    <div className="panel fade-in">
      <div className="hero-banner">
        <div className="hero-banner-left">
          <div className="hero-logo-box">
            <img src="/booknest-logo.png" alt="BookNest Logo" />
          </div>
          <div>
            <div className="hero-eyebrow">
              <Sparkles size={12} />
              <span>BookNest Live Hub · Supabase Connected</span>
            </div>
            <h1>Welcome back to BookNest, {user.name}!</h1>
            <p>
              Digital Public Library &amp; Book Exchange System
              {summary
                ? ` · ${summary.availableCopies.toLocaleString()} of ${summary.totalCopies.toLocaleString()} copies ready across ${summary.totalTitles} titles`
                : ' — Community & School Hub'}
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

      {/* Category Browse: Interactive Slide Deck vs 8-Card Grid */}
      <ScrollReveal direction="up" delay={0}>
        <div className="dashboard-section-block">
          <div className="sec-title" style={{ flexWrap: 'wrap', gap: 10 }}>
            <div>
              <span>Available Books per Category</span>
              <div style={{ fontSize: 12, fontWeight: 500, color: '#64748b', marginTop: 2 }}>
                Swipe cards or click any category to explore the live catalog
              </div>
            </div>
            <SlideTabs
              ariaLabel="Category layout mode"
              variant="navy"
              activeId={catView}
              onChange={(next, dir) => {
                setCatSlideDir(dir);
                setCatView(next);
              }}
              tabs={[
                { id: 'deck', label: 'Swipe Slides', icon: <SlidersHorizontal size={13} /> },
                { id: 'grid', label: 'All 8 Grid', icon: <LayoutGrid size={13} /> },
              ]}
            />
          </div>

          <SlidePanel
            slideKey={catView}
            direction={catSlideDir}
            onSwipeLeft={() => {
              if (catView === 'deck') {
                setCatSlideDir(1);
                setCatView('grid');
              }
            }}
            onSwipeRight={() => {
              if (catView === 'grid') {
                setCatSlideDir(-1);
                setCatView('deck');
              }
            }}
          >
            {catView === 'deck' ? (
              <SwipeDeck
                items={data.categories}
                keyExtractor={(c) => c.name}
                slidesPerView={{ mobile: 1, tablet: 2, desktop: 4 }}
                gap={14}
                renderItem={(cat) => {
                  const palette = CAT_COLORS[cat.name] || { fg: '#0e9aa7', bg: '#e6f6f8' };
                  const sharePct =
                    totalCatCopies > 0
                      ? Math.min(100, Math.round((cat.count / totalCatCopies) * 100))
                      : 0;
                  return (
                    <Link
                      href={`/donations?tab=catalog&category=${encodeURIComponent(cat.name)}`}
                      className="cat-card"
                      style={{
                        borderTop: `3px solid ${palette.fg}`,
                        height: '100%',
                      }}
                    >
                      <div className="card-top">
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
                          <div className="card-val">
                            <AnimatedNumber value={cat.count} />
                          </div>
                          <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>
                            copies
                          </span>
                        </div>
                        <div className="icon-badge" style={{ background: palette.bg }}>
                          <Book size={19} color={palette.fg} />
                        </div>
                      </div>
                      <div
                        className="card-lbl"
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                      >
                        <span>{cat.name}</span>
                        <ArrowUpRight size={14} className="cat-arrow" color={palette.fg} />
                      </div>
                      <div className="book-stock-bar" title={`${sharePct}% of available catalog`}>
                        <div
                          className="book-stock-fill"
                          style={{
                            width: `${cat.count > 0 ? Math.max(8, sharePct) : 0}%`,
                            background: palette.fg,
                          }}
                        />
                      </div>
                    </Link>
                  );
                }}
              />
            ) : (
              <div className="grid-4" style={{ marginBottom: 0 }}>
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
                          <span style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>
                            copies
                          </span>
                        </div>
                        <div className="icon-badge" style={{ background: palette.bg }}>
                          <Book size={19} color={palette.fg} />
                        </div>
                      </div>
                      <div
                        className="card-lbl"
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
                      >
                        <span>{cat.name}</span>
                        <ArrowUpRight size={14} className="cat-arrow" color={palette.fg} />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </SlidePanel>
        </div>
      </ScrollReveal>

      {/* Dynamic Analytics & Visualizations Row */}
      <ScrollReveal direction="up" delay={1}>
        <div className="grid-2-analytics">
          <CategoryBarChart categories={data.categories} palette={CAT_COLORS} />
          <AvailabilityDonut
            totalTitles={summary?.totalTitles ?? recentBooks.length}
            totalCopies={summary?.totalCopies ?? totalCatCopies}
            availableCopies={summary?.availableCopies ?? totalCatCopies}
            issuedCopies={summary?.issuedCopies ?? 0}
            lowStockCount={summary?.lowStockCount ?? 0}
          />
        </div>
      </ScrollReveal>

      {/* Community KPIs */}
      <ScrollReveal direction="up" delay={1}>
        <h2 className="sec-title">Community Activity Overview</h2>
        <div className="grid-4">
          {kpiCards.map((kpi, idx) => (
            <Link
              key={kpi.label}
              href={kpi.href}
              className="kpi-card stagger-card"
              style={{ ['--stagger' as string]: idx }}
            >
              <div className="card-top">
                <div className="card-val">
                  <AnimatedNumber value={kpi.value} />
                </div>
                <div className="icon-badge" style={{ background: kpi.bg }}>
                  {kpi.icon}
                </div>
              </div>
              <div
                className="card-lbl"
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
              >
                <span>{kpi.label}</span>
                <ArrowUpRight size={14} className="cat-arrow" color="#0e9aa7" />
              </div>
              <div className="kpi-sub">{kpi.sub}</div>
            </Link>
          ))}
        </div>
      </ScrollReveal>

      {/* Circulation & Exchange Pipeline */}
      {wf && (
        <ScrollReveal direction="up" delay={1}>
          <div className="dashboard-section-block">
            <div className="pipeline-card">
              <div className="sec-title" style={{ marginBottom: 4 }}>
                <span>Live Circulation &amp; Exchange Pipeline</span>
                <Link
                  href="/borrow"
                  style={{ fontSize: 12.5, fontWeight: 700, color: '#0e9aa7' }}
                >
                  Manage Circulation →
                </Link>
              </div>
              <div className="pipeline-bar" role="img" aria-label="Borrowing status distribution">
                {borrowTotal > 0 ? (
                  <>
                    <div
                      className="pipeline-seg"
                      style={{
                        width: `${(wf.pendingBorrows / borrowTotal) * 100}%`,
                        background: '#d97706',
                      }}
                      title={`Pending: ${wf.pendingBorrows}`}
                    />
                    <div
                      className="pipeline-seg"
                      style={{
                        width: `${(wf.issuedBorrows / borrowTotal) * 100}%`,
                        background: '#0284c7',
                      }}
                      title={`Issued: ${wf.issuedBorrows}`}
                    />
                    <div
                      className="pipeline-seg"
                      style={{
                        width: `${(wf.overdueBorrows / borrowTotal) * 100}%`,
                        background: '#dc2626',
                      }}
                      title={`Overdue: ${wf.overdueBorrows}`}
                    />
                    <div
                      className="pipeline-seg"
                      style={{
                        width: `${(wf.returnedBorrows / borrowTotal) * 100}%`,
                        background: '#16a34a',
                      }}
                      title={`Returned: ${wf.returnedBorrows}`}
                    />
                  </>
                ) : (
                  <div className="pipeline-seg" style={{ width: '100%', background: '#e2e8f0' }} />
                )}
              </div>
              <div className="pipeline-legend">
                <span>
                  <span className="pipeline-dot" style={{ background: '#d97706' }} />
                  Pending Borrows: <strong>{wf.pendingBorrows}</strong>
                </span>
                <span>
                  <span className="pipeline-dot" style={{ background: '#0284c7' }} />
                  Issued: <strong>{wf.issuedBorrows}</strong>
                </span>
                <span>
                  <span className="pipeline-dot" style={{ background: '#dc2626' }} />
                  Overdue: <strong>{wf.overdueBorrows}</strong>
                </span>
                <span>
                  <span className="pipeline-dot" style={{ background: '#16a34a' }} />
                  Returned: <strong>{wf.returnedBorrows}</strong>
                </span>
                <span style={{ marginLeft: 'auto', color: '#0f2744' }}>
                  Exchanges: <strong>{wf.proposedExchanges}</strong> proposed ·{' '}
                  <strong>{wf.completedExchanges}</strong> completed
                </span>
              </div>
            </div>
          </div>
        </ScrollReveal>
      )}

      {/* Recently Added Books Swipe Showcase */}
      {recentBooks.length > 0 && (
        <ScrollReveal direction="up" delay={1}>
          <SwipeDeck
            title="Recently Added Books Showcase"
            subtitle="Drag or swipe horizontally to preview latest catalog additions, or tap any title to inspect"
            items={recentBooks}
            keyExtractor={(b) => b.id}
            slidesPerView={{ mobile: 1, tablet: 2, desktop: 3 }}
            gap={14}
            headerRight={
              <Link
                href="/donations?tab=catalog"
                className="btn-secondary"
                style={{ fontSize: 12, padding: '6px 12px' }}
              >
                View Full Catalog →
              </Link>
            }
            renderItem={(b) => {
              const palette = CAT_COLORS[b.category] || { fg: '#0e9aa7', bg: '#e6f6f8' };
              const availPct =
                b.total_copies > 0
                  ? Math.round((b.available_copies / b.total_copies) * 100)
                  : 0;
              return (
                <div className="book-spotlight-card">
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        marginBottom: 8,
                      }}
                    >
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 800,
                          padding: '3px 9px',
                          borderRadius: 999,
                          background: palette.bg,
                          color: palette.fg,
                        }}
                      >
                        {b.category}
                      </span>
                      <span
                        className={`badge ${b.available_copies > 0 ? 'badge-green' : 'badge-red'}`}
                        style={{ fontSize: 11 }}
                      >
                        {b.available_copies} / {b.total_copies} avail
                      </span>
                    </div>
                    <div className="record-card-title">{b.title}</div>
                    <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                      by {b.author} · {b.book_condition}
                    </div>
                    <div className="book-stock-bar">
                      <div
                        className="book-stock-fill"
                        style={{
                          width: `${availPct}%`,
                          background: b.available_copies > 0 ? '#16a34a' : '#dc2626',
                        }}
                      />
                    </div>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      paddingTop: 6,
                      borderTop: '1px solid #f1f5f9',
                    }}
                  >
                    <span style={{ fontSize: 11.5, color: '#94a3b8' }}>
                      {b.date_added ? `Added ${b.date_added}` : 'Library Catalog'}
                    </span>
                    <button
                      type="button"
                      className="btn-sm btn-edit"
                      style={{ marginRight: 0 }}
                      onClick={() => setSelectedBook(b)}
                    >
                      Inspect →
                    </button>
                  </div>
                </div>
              );
            }}
          />
        </ScrollReveal>
      )}

      <SlideDrawer
        open={selectedBook !== null}
        onClose={() => setSelectedBook(null)}
        title={selectedBook?.title || 'Book Details'}
        subtitle={selectedBook ? `by ${selectedBook.author}` : undefined}
        side="right"
      >
        {selectedBook && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="drawer-kv-grid">
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Category</div>
                <div className="drawer-kv-val">{selectedBook.category}</div>
              </div>
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Condition</div>
                <div className="drawer-kv-val">{selectedBook.book_condition}</div>
              </div>
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Available Copies</div>
                <div
                  className="drawer-kv-val"
                  style={{ color: selectedBook.available_copies > 0 ? '#15803d' : '#dc2626' }}
                >
                  {selectedBook.available_copies} of {selectedBook.total_copies}
                </div>
              </div>
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Date Added</div>
                <div className="drawer-kv-val">{selectedBook.date_added || '—'}</div>
              </div>
            </div>

            <div className="pipeline-card">
              <div style={{ fontSize: 12.5, fontWeight: 700, color: '#0f2744', marginBottom: 6 }}>
                <Sparkles size={13} style={{ display: 'inline', marginRight: 5, color: '#0e9aa7' }} />
                Quick Circulation Actions
              </div>
              <p style={{ fontSize: 12.5, color: '#475569', lineHeight: 1.5, marginBottom: 12 }}>
                Jump directly to borrowing, peer exchange, or catalog inventory for this title.
              </p>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Link
                  href="/borrow"
                  className="btn-primary"
                  style={{ width: '100%' }}
                  onClick={() => setSelectedBook(null)}
                >
                  <BookOpen size={15} /> Request / Issue Borrow
                </Link>
                <Link
                  href="/exchanges"
                  className="btn-secondary"
                  style={{ width: '100%' }}
                  onClick={() => setSelectedBook(null)}
                >
                  <RefreshCw size={15} /> Propose Book Exchange
                </Link>
                <Link
                  href={`/donations?tab=catalog&category=${encodeURIComponent(selectedBook.category)}`}
                  className="btn-secondary"
                  style={{ width: '100%' }}
                  onClick={() => setSelectedBook(null)}
                >
                  <Search size={15} /> View {selectedBook.category} Shelf
                </Link>
              </div>
            </div>
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}

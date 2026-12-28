'use client';

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Home,
  Users,
  BookOpen,
  ClipboardList,
  RefreshCw,
  UserCog,
  ChevronDown,
  LogOut,
  ShieldCheck,
  User,
  Menu,
  Loader2,
  Building2,
  Search,
  Sparkles,
  ArrowRight,
} from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { roleLabel } from '@/lib/db';
import { ScrollProgressBar, SlideDrawer } from './SwipeMotion';

export default function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdSelected, setCmdSelected] = useState(0);
  const [scrolled, setScrolled] = useState(false);
  const [navLoading, setNavLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const cmdInputRef = useRef<HTMLInputElement>(null);

  // Sliding sidebar indicator refs
  const navContainerRef = useRef<HTMLDivElement>(null);
  const linkRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());
  const [activePill, setActivePill] = useState<{ top: number; height: number; ready: boolean }>({
    top: 0,
    height: 0,
    ready: false,
  });

  const navItems = useMemo(
    () =>
      [
        { href: '/', label: 'Home', hint: 'Dashboard, visuals & live metrics', icon: Home, minRole: 5 },
        { href: '/donors', label: 'Donors', hint: 'Schools & community book donors', icon: Users, minRole: 2 },
        {
          href: '/donations',
          label: 'Book Donations',
          hint: 'Donation logs & full catalog inventory',
          icon: BookOpen,
          minRole: 5,
        },
        {
          href: '/borrow',
          label: 'Borrow & Returns',
          hint: 'Issue copies, track due dates & returns',
          icon: ClipboardList,
          minRole: 5,
        },
        {
          href: '/exchanges',
          label: 'Book Exchanges',
          hint: 'Coordinate peer-to-peer book swaps',
          icon: RefreshCw,
          minRole: 5,
        },
        { href: '/users', label: 'Users', hint: 'Manage roles & user accounts', icon: UserCog, minRole: 1 },
      ].filter((item) => user.type <= item.minRole),
    [user.type]
  );

  const measureSidebarPill = useCallback(() => {
    const activeLink = linkRefs.current.get(pathname);
    if (!activeLink) {
      setActivePill((prev) => ({ ...prev, ready: false }));
      return;
    }
    setActivePill({
      top: activeLink.offsetTop,
      height: activeLink.offsetHeight,
      ready: true,
    });
  }, [pathname]);

  useLayoutEffect(() => {
    measureSidebarPill();
  }, [measureSidebarPill, navItems]);

  useEffect(() => {
    const container = navContainerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => measureSidebarPill());
    ro.observe(container);
    window.addEventListener('resize', measureSidebarPill);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', measureSidebarPill);
    };
  }, [measureSidebarPill]);

  useEffect(() => {
    setNavLoading(false);
    setMenuOpen(false);
    setMobileNavOpen(false);
    setCmdOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onScroll() {
      setScrolled((window.scrollY || 0) > 12);
    }
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    function onGlobalKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdQuery('');
        setCmdSelected(0);
        setCmdOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setMenuOpen(false);
        setCmdOpen(false);
      }
    }
    window.addEventListener('keydown', onGlobalKey);
    return () => window.removeEventListener('keydown', onGlobalKey);
  }, []);

  useEffect(() => {
    if (cmdOpen) {
      setTimeout(() => cmdInputRef.current?.focus(), 20);
    }
  }, [cmdOpen]);

  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.push('/login');
      router.refresh();
    }
  }, [router]);

  const cmdActions = useMemo(() => {
    const routeActions = navItems.map((item) => ({
      id: item.href,
      label: item.label,
      sub: item.hint,
      icon: item.icon,
      run: () => {
        setCmdOpen(false);
        if (pathname !== item.href) {
          setNavLoading(true);
          router.push(item.href);
        }
      },
    }));

    const quickExtras = [
      {
        id: 'catalog-tab',
        label: 'Browse Book Catalog',
        sub: 'Jump straight to searchable catalog inventory',
        icon: Search,
        run: () => {
          setCmdOpen(false);
          setNavLoading(true);
          router.push('/donations?tab=catalog');
        },
      },
      {
        id: 'logout',
        label: 'Sign Out of BookNest',
        sub: `End session for @${user.username}`,
        icon: LogOut,
        run: () => {
          setCmdOpen(false);
          handleLogout();
        },
      },
    ];

    const all = [...routeActions, ...quickExtras];
    const q = cmdQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (a) => a.label.toLowerCase().includes(q) || a.sub.toLowerCase().includes(q)
    );
  }, [navItems, cmdQuery, pathname, router, user.username, handleLogout]);

  useEffect(() => {
    setCmdSelected(0);
  }, [cmdQuery]);

  const portalTitle =
    user.type === 1
      ? 'Admin Portal'
      : user.type === 4
        ? 'Student Portal'
        : user.type === 5
          ? 'Professor Portal'
          : 'Community Portal';

  const dockItems = useMemo(
    () =>
      [
        { href: '/', label: 'Home', icon: Home },
        { href: '/donations', label: 'Catalog', icon: BookOpen },
        { href: '/borrow', label: 'Borrow', icon: ClipboardList },
        { href: '/exchanges', label: 'Swaps', icon: RefreshCw },
      ],
    []
  );

  function renderNavLinks(onNavigate?: () => void, withIndicator = false) {
    return (
      <div className="sidebar-nav-wrap" ref={withIndicator ? navContainerRef : undefined}>
        {withIndicator && (
          <div
            className="sidebar-active-pill"
            aria-hidden="true"
            style={{
              transform: `translate3d(0, ${activePill.top}px, 0)`,
              height: `${activePill.height}px`,
              opacity: activePill.ready ? 1 : 0,
            }}
          />
        )}
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              ref={(el) => {
                if (!withIndicator) return;
                if (el) linkRefs.current.set(item.href, el);
                else linkRefs.current.delete(item.href);
              }}
              href={item.href}
              onClick={() => {
                if (pathname !== item.href) setNavLoading(true);
                onNavigate?.();
              }}
              className={`nav-link ${isActive ? 'active' : ''}`}
            >
              <Icon size={17} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <ScrollProgressBar />

      <header className={`topbar ${scrolled ? 'is-scrolled' : ''}`}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation drawer"
          >
            <Menu size={18} />
          </button>
          <Link href="/" className="topbar-brand-wrap">
            <div className="topbar-logo-pill">
              <img src="/booknest-logo.png" alt="BookNest Logo" />
            </div>
            <div>
              <div className="topbar-brand-title">
                Book<span>Nest</span>
              </div>
              <div className="topbar-brand-sub">Digital Public Library &amp; Book Exchange</div>
            </div>
          </Link>
        </div>

        <div className="topbar-right" ref={dropdownRef}>
          <button
            type="button"
            className="cmd-trigger-btn"
            onClick={() => {
              setCmdQuery('');
              setCmdSelected(0);
              setCmdOpen(true);
            }}
            aria-label="Open quick navigation palette"
          >
            <Search size={14} />
            <span className="cmd-label-desktop">Quick Jump</span>
            <span className="cmd-kbd cmd-label-desktop">Ctrl+K</span>
          </button>

          <span className="role-chip-top">
            <span className="live-dot" aria-hidden="true" />
            <span>{roleLabel(user.type)}</span>
          </span>

          <button
            type="button"
            className="user-menu-btn"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
          >
            {user.type === 1 ? <ShieldCheck size={15} /> : <User size={15} />}
            <span>{user.name}</span>
            <ChevronDown size={15} className={`chevron-rot ${menuOpen ? 'open' : ''}`} />
          </button>

          {menuOpen && (
            <div className="user-dropdown">
              <div className="user-dropdown-meta">
                <div style={{ fontWeight: 800, color: '#0f2744' }}>{user.name}</div>
                <div style={{ color: '#64748b', marginTop: 2 }}>
                  @{user.username} · {roleLabel(user.type)}
                </div>
                {user.institution && (
                  <div
                    style={{
                      color: '#475569',
                      marginTop: 5,
                      fontSize: 11.5,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <Building2 size={12} color="#0e9aa7" />
                    <span>{user.institution}</span>
                  </div>
                )}
                {user.email && (
                  <div style={{ color: '#94a3b8', marginTop: 3, fontSize: 11.5 }}>{user.email}</div>
                )}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="btn-sm btn-del"
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  marginRight: 0,
                  padding: '8px 10px',
                }}
              >
                {loggingOut ? <Loader2 size={14} className="spin" /> : <LogOut size={14} />}
                <span>{loggingOut ? 'Signing Out...' : 'Sign Out'}</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {navLoading && <div className="route-progress-bar" />}

      <div className="app-body">
        <aside className="sidebar">
          <nav aria-label="Primary Workspace Navigation">
            <div className="sidebar-section-label">Workspace</div>
            {renderNavLinks(undefined, true)}
          </nav>

          <div className="sidebar-footer-card">
            <strong>
              <Sparkles size={13} color="#0e9aa7" />
              <span>{portalTitle}</span>
            </strong>
            <span>Signed in as @{user.username}</span>
            {user.institution && (
              <div style={{ marginTop: 3, fontSize: 11, color: '#64748b' }}>{user.institution}</div>
            )}
          </div>
        </aside>

        <main className="main-area">
          <div key={pathname} className="page-transition">
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Floating Quick-Nav Dock */}
      <nav className="mobile-bottom-dock" aria-label="Mobile quick navigation">
        {dockItems.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => {
                if (pathname !== item.href) setNavLoading(true);
              }}
              className={`mobile-dock-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={17} />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          className="mobile-dock-item"
          style={{ border: 'none', background: 'transparent', cursor: 'pointer' }}
          onClick={() => setMobileNavOpen(true)}
        >
          <Menu size={17} />
          <span>Menu</span>
        </button>
      </nav>

      {/* Mobile Swipeable Navigation Drawer */}
      <SlideDrawer
        open={mobileNavOpen}
        onClose={() => setMobileNavOpen(false)}
        side="left"
        width={296}
        title="BookNest Navigation"
        subtitle={`${user.name} · ${roleLabel(user.type)}`}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <nav aria-label="Mobile Navigation Drawer">{renderNavLinks(() => setMobileNavOpen(false), false)}</nav>

          <div className="sidebar-footer-card" style={{ marginTop: 6 }}>
            <strong>
              <Sparkles size={13} color="#0e9aa7" />
              <span>{portalTitle}</span>
            </strong>
            <span>@{user.username}</span>
            {user.institution && (
              <div style={{ marginTop: 3, fontSize: 11, color: '#64748b' }}>{user.institution}</div>
            )}
          </div>

          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="btn-sm btn-del"
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              padding: '9px 12px',
            }}
          >
            {loggingOut ? <Loader2 size={14} className="spin" /> : <LogOut size={14} />}
            <span>{loggingOut ? 'Signing Out...' : 'Sign Out'}</span>
          </button>
        </div>
      </SlideDrawer>

      {/* Quick Jump Command Palette */}
      {cmdOpen && (
        <div
          className="cmd-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Quick workspace navigation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setCmdOpen(false);
          }}
        >
          <div className="cmd-dialog">
            <div className="cmd-input-row">
              <Search size={17} color="#0e9aa7" />
              <input
                ref={cmdInputRef}
                type="text"
                className="cmd-input"
                placeholder="Jump to page or action..."
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setCmdSelected((prev) =>
                      cmdActions.length ? (prev + 1) % cmdActions.length : 0
                    );
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setCmdSelected((prev) =>
                      cmdActions.length
                        ? (prev - 1 + cmdActions.length) % cmdActions.length
                        : 0
                    );
                  } else if (e.key === 'Enter' && cmdActions[cmdSelected]) {
                    e.preventDefault();
                    cmdActions[cmdSelected].run();
                  }
                }}
              />
              <span className="cmd-kbd">Esc</span>
            </div>
            <div className="cmd-list">
              {cmdActions.length === 0 ? (
                <div style={{ padding: '20px 14px', textAlign: 'center', fontSize: 13, color: '#64748b' }}>
                  No matching BookNest actions found.
                </div>
              ) : (
                cmdActions.map((act, idx) => {
                  const Icon = act.icon;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      className={`cmd-item ${idx === cmdSelected ? 'is-selected' : ''}`}
                      onClick={act.run}
                    >
                      <div className="cmd-item-left">
                        <div className="cmd-item-icon">
                          <Icon size={16} />
                        </div>
                        <div>
                          <div className="cmd-item-title">{act.label}</div>
                          <div className="cmd-item-sub">{act.sub}</div>
                        </div>
                      </div>
                      <ArrowRight size={14} color="#94a3b8" />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

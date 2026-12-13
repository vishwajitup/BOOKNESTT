'use client';

import React, { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { roleLabel } from '@/lib/db';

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
  const [navLoading, setNavLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setNavLoading(false);
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setMenuOpen(false);
    }
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const navItems = [
    { href: '/', label: 'Home', icon: Home, minRole: 5 },
    { href: '/donors', label: 'Donors', icon: Users, minRole: 2 },
    { href: '/donations', label: 'Book Donations', icon: BookOpen, minRole: 5 },
    { href: '/borrow', label: 'Borrow & Returns', icon: ClipboardList, minRole: 5 },
    { href: '/exchanges', label: 'Book Exchanges', icon: RefreshCw, minRole: 5 },
    { href: '/users', label: 'Users', icon: UserCog, minRole: 1 },
  ].filter((item) => user.type <= item.minRole);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="app-shell">
      <header className="topbar">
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

        <div className="topbar-right" ref={dropdownRef}>
          <span className="role-chip-top">{roleLabel(user.type)}</span>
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
                <div style={{ fontWeight: 700, color: '#132a46' }}>{user.name}</div>
                <div style={{ color: '#64748b', marginTop: 2 }}>
                  @{user.username} · {roleLabel(user.type)}
                </div>
                {user.email && (
                  <div style={{ color: '#94a3b8', marginTop: 2, fontSize: 11.5 }}>{user.email}</div>
                )}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="btn-sm btn-del"
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  marginRight: 0,
                  padding: '7px 10px',
                }}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          )}
        </div>
      </header>

      {navLoading && <div className="route-progress-bar" />}

      <div className="app-body">
        <aside className="sidebar">
          <nav>
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => {
                    if (pathname !== item.href) setNavLoading(true);
                  }}
                  className={`nav-link ${isActive ? 'active' : ''}`}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="sidebar-footer-card">
            <strong>
              {user.type === 1
                ? 'Admin Portal'
                : user.type === 4
                  ? 'Student Portal'
                  : user.type === 5
                    ? 'Professor Portal'
                    : 'Community Portal'}
            </strong>
            <span>Signed in as @{user.username}</span>
          </div>
        </aside>
        <main className="main-area">
          <div key={pathname} className="page-transition">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

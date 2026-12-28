'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Eye, EyeOff, Loader2, Mail, RotateCw } from 'lucide-react';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { ALL_ROLE_TYPES, roleLabel } from '@/lib/db';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import AnimatedNumber from './AnimatedNumber';
import { useToast } from './ToastProvider';
import { SlidePanel, SlideTabs, SwipeActionCard } from './SwipeMotion';

interface UserRow {
  id: number;
  name: string;
  username: string;
  email?: string;
  institution?: string;
  type: number;
}

type RoleFilter = 'all' | '1' | '2' | '3' | '4' | '5';

function roleBadgeClass(type: number): string {
  if (type === 1) return 'badge-red';
  if (type === 2) return 'badge-amber';
  if (type === 4) return 'badge-blue';
  if (type === 5) return 'badge-green';
  return 'badge-slate';
}

export default function UsersClient({ currentUserId }: { currentUserId: number }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');

  const [roleFilter, setRoleFilter] = useState<RoleFilter>('all');
  const [filterDir, setFilterDir] = useState<1 | -1>(1);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  const [search, setSearch] = useState('');
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [form, setForm] = useState({
    name: '',
    username: '',
    email: '',
    institution: 'Community Hub',
    password: '',
    type: 3,
  });
  const [showPwd, setShowPwd] = useState(false);
  const [error, setError] = useState('');
  const [bannerErr, setBannerErr] = useState('');
  const [bannerOk, setBannerOk] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const loadUsers = useCallback(async () => {
    setLoadErr('');
    try {
      const res = await fetch('/api/users', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to load users.');
      setUsers(data.users || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load user directory.';
      setLoadErr(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: users.length, '1': 0, '2': 0, '3': 0, '4': 0, '5': 0 };
    for (const u of users) {
      const k = String(u.type);
      if (k in map) map[k] += 1;
    }
    return map;
  }, [users]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && String(u.type) !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.institution || '').toLowerCase().includes(q) ||
        roleLabel(u.type).toLowerCase().includes(q)
      );
    });
  }, [users, search, roleFilter]);

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(filtered.length / perPage));
    if (page > maxPage) setPage(maxPage);
  }, [filtered.length, perPage, page]);

  const paginated = useMemo(() => {
    const start = (page - 1) * perPage;
    return filtered.slice(start, start + perPage);
  }, [filtered, page, perPage]);

  function openNew() {
    setEditing(null);
    setForm({
      name: '',
      username: '',
      email: '',
      institution: 'Community Hub',
      password: '',
      type: 3,
    });
    setShowPwd(false);
    setError('');
    setModalOpen(true);
  }

  function openEdit(u: UserRow) {
    setEditing(u);
    setForm({
      name: u.name,
      username: u.username,
      email: u.email || '',
      institution: u.institution || 'Community Hub',
      password: '',
      type: u.type,
    });
    setShowPwd(false);
    setError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const url = editing ? `/api/users/${editing.id}` : '/api/users';
      const method = editing ? 'PATCH' : 'POST';
      const payload = editing
        ? {
            name: form.name,
            username: form.username,
            email: form.email,
            institution: form.institution,
            type: form.type,
          }
        : form;

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to save user.');
        return;
      }
      setModalOpen(false);
      setBannerErr('');
      const okMsg = editing ? 'User account updated.' : 'New user provisioned in Supabase.';
      setBannerOk(okMsg);
      toast.success(okMsg);
      await loadUsers();
    } catch {
      setError('Network error while saving user account.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTargetId) return;
    setDeleteBusy(true);
    setBannerErr('');
    try {
      const res = await fetch(`/api/users/${deleteTargetId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || 'Failed to delete user.';
        setBannerErr(errMsg);
        toast.error(errMsg);
        return;
      }
      setBannerOk('User profile removed.');
      toast.success('User profile removed.');
      await loadUsers();
    } catch {
      setBannerErr('Network error while deleting user.');
      toast.error('Network error while deleting user.');
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <h1>List of Registered Users</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadUsers()}
            title="Refresh users"
          >
            <RotateCw size={14} />
          </button>
          <button type="button" className="btn-primary" onClick={openNew}>
            + New User
          </button>
        </div>
      </div>

      {!loading && (
        <div className="workspace-summary-strip">
          {[
            { id: 'all' as RoleFilter, label: 'All Accounts', val: counts.all, badge: 'badge-slate' },
            { id: '1' as RoleFilter, label: 'Admins', val: counts['1'], badge: 'badge-red' },
            { id: '2' as RoleFilter, label: 'Coordinators', val: counts['2'], badge: 'badge-amber' },
            { id: '4' as RoleFilter, label: 'Students', val: counts['4'], badge: 'badge-blue' },
            { id: '5' as RoleFilter, label: 'Professors', val: counts['5'], badge: 'badge-green' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`summary-pill-card ${roleFilter === pill.id ? 'is-active' : ''}`}
              onClick={() => {
                setFilterDir(1);
                setRoleFilter(pill.id);
                setPage(1);
              }}
            >
              <div>
                <div className="summary-pill-label">{pill.label}</div>
                <div className="summary-pill-val">
                  <AnimatedNumber value={pill.val} />
                </div>
              </div>
              <span className={`badge ${pill.badge}`}>{pill.label.split(' ')[0]}</span>
            </button>
          ))}
        </div>
      )}

      <div style={{ marginBottom: 14 }}>
        <SlideTabs
          ariaLabel="Filter users by role"
          variant="navy"
          activeId={roleFilter}
          onChange={(next, dir) => {
            setFilterDir(dir);
            setRoleFilter(next);
            setPage(1);
          }}
          tabs={[
            { id: 'all', label: 'All Users', badge: counts.all },
            { id: '1', label: 'Admins', badge: counts['1'] },
            { id: '2', label: 'Coordinators', badge: counts['2'] },
            { id: '3', label: 'Community', badge: counts['3'] },
            { id: '4', label: 'Students', badge: counts['4'] },
            { id: '5', label: 'Professors', badge: counts['5'] },
          ]}
        />
      </div>

      <FeedbackBanner
        error={loadErr || bannerErr}
        success={bannerOk}
        onClear={() => {
          setLoadErr('');
          setBannerErr('');
          setBannerOk('');
        }}
      />

      <TableTopControls
        perPage={perPage}
        onPerPageChange={(n) => {
          setPerPage(n);
          setPage(1);
        }}
        search={search}
        onSearchChange={(s) => {
          setSearch(s);
          setPage(1);
        }}
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        searchPlaceholder="Search name, username, email, role..."
      />

      {loading ? (
        <TableSkeleton cols={6} rows={3} />
      ) : (
        <SlidePanel slideKey={`${roleFilter}-${viewMode}`} direction={filterDir}>
          {viewMode === 'table' ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Name</th>
                    <th>Username</th>
                    <th>Email &amp; Hub</th>
                    <th>Role Type</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty-state-cell">
                        No users found.
                      </td>
                    </tr>
                  ) : (
                    paginated.map((u, idx) => (
                      <tr
                        key={u.id}
                        className="row-animate"
                        style={{ ['--row-idx' as string]: idx }}
                      >
                        <td>{(page - 1) * perPage + idx + 1}</td>
                        <td>
                          <strong>{u.name}</strong>
                          {u.id === currentUserId && (
                            <span style={{ fontSize: 11, color: '#0e9aa7', marginLeft: 6 }}>
                              (You)
                            </span>
                          )}
                        </td>
                        <td>@{u.username}</td>
                        <td>
                          <div>{u.email || '—'}</div>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>
                            {u.institution || 'Community Hub'}
                          </div>
                        </td>
                        <td>
                          <span className={`badge ${roleBadgeClass(u.type)}`}>
                            {roleLabel(u.type)}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn-sm btn-edit"
                            onClick={() => openEdit(u)}
                          >
                            Edit
                          </button>
                          {u.id !== currentUserId && (
                            <button
                              type="button"
                              className="btn-sm btn-del"
                              onClick={() => setDeleteTargetId(u.id)}
                            >
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : paginated.length === 0 ? (
            <div className="empty-state-cell">No users found.</div>
          ) : (
            <div className="cards-grid-3">
              {paginated.map((u) => (
                <SwipeActionCard
                  key={u.id}
                  onSwipeLeft={() => openEdit(u)}
                  leftLabel="Edit User"
                  leftTone="blue"
                >
                  <div className="record-card-top">
                    <div>
                      <div className="record-card-title">
                        {u.name}
                        {u.id === currentUserId && (
                          <span style={{ fontSize: 11, color: '#0e9aa7', marginLeft: 6 }}>
                            (You)
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b' }}>@{u.username}</div>
                    </div>
                    <span className={`badge ${roleBadgeClass(u.type)}`}>{roleLabel(u.type)}</span>
                  </div>
                  <div className="record-card-meta">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Mail size={12} color="#64748b" /> {u.email || '—'}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Building2 size={12} color="#64748b" /> {u.institution || 'Community Hub'}
                    </div>
                  </div>
                  <div className="record-card-actions">
                    <button type="button" className="btn-sm btn-edit" onClick={() => openEdit(u)}>
                      Edit
                    </button>
                    {u.id !== currentUserId && (
                      <button
                        type="button"
                        className="btn-sm btn-del"
                        onClick={() => setDeleteTargetId(u.id)}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </SwipeActionCard>
              ))}
            </div>
          )}
        </SlidePanel>
      )}

      <TablePagination
        total={filtered.length}
        page={page}
        perPage={perPage}
        onPageChange={setPage}
      />

      <ConfirmModal
        open={deleteTargetId !== null}
        title="Delete User Account"
        message="Remove this user profile from BookNest? They will lose portal access immediately."
        busy={deleteBusy}
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
      />

      <AnimatedModal
        open={modalOpen}
        title={editing ? 'Edit User' : 'Create New User'}
        onClose={() => setModalOpen(false)}
        busy={saving}
      >
        <form onSubmit={handleSave}>
          {error && <div className="alert-err">{error}</div>}
          <div className="form-group">
            <label>Full Name</label>
            <input
              className="form-input"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="form-row-2">
            <div className="form-group">
              <label>Username</label>
              <input
                className="form-input"
                required
                minLength={2}
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Institution / Hub</label>
              <input
                className="form-input"
                value={form.institution}
                onChange={(e) => setForm({ ...form, institution: e.target.value })}
              />
            </div>
          </div>
          <div className="form-group">
            <label>Email Address</label>
            <input
              className="form-input"
              type="email"
              placeholder="user@example.com (optional on create)"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          {!editing && (
            <div className="form-group">
              <label>Initial Password (6+ characters)</label>
              <div className="password-wrap">
                <input
                  className="form-input"
                  type={showPwd ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  style={{ paddingRight: 40 }}
                />
                <button
                  type="button"
                  className="password-toggle"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
                >
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          )}
          <div className="form-group">
            <label>Role Type</label>
            <select
              className="form-input"
              value={form.type}
              onChange={(e) => setForm({ ...form, type: Number(e.target.value) })}
            >
              {ALL_ROLE_TYPES.map((roleNum) => (
                <option key={roleNum} value={roleNum}>
                  {roleLabel(roleNum)}
                </option>
              ))}
            </select>
          </div>
          <div className="modal-actions">
            <button
              type="button"
              className="btn-secondary"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? (
                <>
                  <Loader2 size={14} className="spin" /> Saving...
                </>
              ) : (
                'Save'
              )}
            </button>
          </div>
        </form>
      </AnimatedModal>
    </div>
  );
}

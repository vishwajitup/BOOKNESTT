'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { roleLabel } from '@/lib/db';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import { useToast } from './ToastProvider';

interface UserRow {
  id: number;
  name: string;
  username: string;
  email?: string;
  institution?: string;
  type: number;
}

export default function UsersClient({ currentUserId }: { currentUserId: number }) {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [form, setForm] = useState({ name: '', username: '', email: '', password: '', type: 3 });
  const [error, setError] = useState('');
  const [bannerErr, setBannerErr] = useState('');
  const [bannerOk, setBannerOk] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  async function loadUsers() {
    const res = await fetch('/api/users');
    const data = await res.json();
    setUsers(data.users || []);
    setLoading(false);
  }

  useEffect(() => {
    loadUsers();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        roleLabel(u.type).toLowerCase().includes(q)
    );
  }, [users, search]);

  const paginated = useMemo(() => {
    const start = (page - 1) * perPage;
    return filtered.slice(start, start + perPage);
  }, [filtered, page, perPage]);

  function openNew() {
    setEditing(null);
    setForm({ name: '', username: '', email: '', password: '', type: 3 });
    setError('');
    setModalOpen(true);
  }

  function openEdit(u: UserRow) {
    setEditing(u);
    setForm({ name: u.name, username: u.username, email: u.email || '', password: '', type: u.type });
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
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save user.');
        setSaving(false);
        return;
      }
      setModalOpen(false);
      setBannerErr('');
      const okMsg = editing ? 'User account updated.' : 'New user provisioned in Supabase.';
      setBannerOk(okMsg);
      toast.success(okMsg);
      await loadUsers();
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
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <h1>List of Registered Users</h1>
        <button type="button" className="btn-primary" onClick={openNew}>
          + New user
        </button>
      </div>

      <FeedbackBanner
        error={bannerErr}
        success={bannerOk}
        onClear={() => {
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
      />

      {loading ? (
        <TableSkeleton cols={5} rows={3} />
      ) : (
        <div className="table-wrap">
          <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Name</th>
              <th>Username</th>
              <th>Role Type</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            {paginated.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', color: '#6b7280' }}>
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
                  <td>{u.name}</td>
                  <td>{u.username}</td>
                  <td>{roleLabel(u.type)}</td>
                  <td>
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
                  </td>
                </tr>
              ))
            )}
          </tbody>
          </table>
        </div>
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
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Username</label>
              <input
                className="form-input"
                required
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
              />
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
                <input
                  className="form-input"
                  type="password"
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
            )}
            <div className="form-group">
              <label>Role Type</label>
              <select
                className="form-input"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: Number(e.target.value) })}
              >
                <option value={1}>Admin / Librarian</option>
                <option value={2}>School Coordinator</option>
                <option value={3}>Community Member</option>
                <option value={4}>Student</option>
                <option value={5}>Professor</option>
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

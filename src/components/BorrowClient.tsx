'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import { useToast } from './ToastProvider';

interface BorrowRequest {
  id: number;
  ref_code: string;
  member_name: string;
  institution: string;
  book_id: number;
  book_title: string;
  available_copies: number;
  issue_date: string;
  due_date: string;
  return_date: string | null;
  status: number;
}

interface BookOpt {
  id: number;
  title: string;
  available_copies: number;
}

function statusBadge(status: number) {
  if (status === 1) return <span className="badge badge-blue">Issued</span>;
  if (status === 2) return <span className="badge badge-green">Returned</span>;
  if (status === 3) return <span className="badge badge-red">Overdue</span>;
  return <span className="badge badge-amber">Pending</span>;
}

export default function BorrowClient({ user }: { user: SessionUser }) {
  const [requests, setRequests] = useState<BorrowRequest[]>([]);
  const [books, setBooks] = useState<BookOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BorrowRequest | null>(null);
  const [form, setForm] = useState({
    member_name: user.name,
    institution: 'Community Reader',
    book_id: '',
    issue_date: new Date().toISOString().slice(0, 10),
    due_date: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString().slice(0, 10),
    status: user.type <= 2 ? 1 : 0,
  });
  const [error, setError] = useState('');
  const [actionMsg, setActionMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  async function loadAll() {
    const [brRes, bkRes] = await Promise.all([fetch('/api/borrow'), fetch('/api/books')]);
    const brJson = await brRes.json();
    const bkJson = await bkRes.json();
    setRequests(brJson.borrow_requests || []);
    setBooks(bkJson.books || []);
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return requests;
    return requests.filter(
      (r) =>
        r.ref_code.toLowerCase().includes(q) ||
        r.member_name.toLowerCase().includes(q) ||
        r.institution.toLowerCase().includes(q) ||
        r.book_title.toLowerCase().includes(q)
    );
  }, [requests, search]);

  const paginated = useMemo(() => {
    const start = (page - 1) * perPage;
    return filtered.slice(start, start + perPage);
  }, [filtered, page, perPage]);

  function openNew() {
    setEditing(null);
    setForm({
      member_name: user.type >= 3 ? user.name : '',
      institution:
        user.institution || (user.type === 2 ? "Alva's High School" : 'Community Reader'),
      book_id: books[0]?.id ? String(books[0].id) : '',
      issue_date: new Date().toISOString().slice(0, 10),
      due_date: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString().slice(0, 10),
      status: user.type <= 2 ? 1 : 0,
    });
    setError('');
    setModalOpen(true);
  }

  function openEdit(r: BorrowRequest) {
    setEditing(r);
    setForm({
      member_name: r.member_name,
      institution: r.institution,
      book_id: String(r.book_id),
      issue_date: r.issue_date,
      due_date: r.due_date,
      status: r.status,
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const url = editing ? `/api/borrow/${editing.id}` : '/api/borrow';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          book_id: Number(form.book_id),
          status: Number(form.status),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save borrow request.');
        setSaving(false);
        return;
      }
      const msg = editing ? 'Borrowing request updated.' : 'Borrowing request submitted.';
      setModalOpen(false);
      setActionMsg('');
      setSuccessMsg(msg);
      toast.success(msg);
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function quickStatus(id: number, status: number) {
    setActionMsg('');
    setSuccessMsg('');
    const res = await fetch(`/api/borrow/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json();
    if (!res.ok) {
      const errMsg = data.error || 'Could not update status.';
      setActionMsg(errMsg);
      toast.error(errMsg);
      return;
    }
    const okMsg = status === 1 ? 'Book marked as Issued.' : 'Book marked as Returned and stock restored.';
    setSuccessMsg(okMsg);
    toast.success(okMsg);
    await loadAll();
  }

  async function confirmDelete() {
    if (!deleteTargetId) return;
    setDeleteBusy(true);
    setActionMsg('');
    try {
      const res = await fetch(`/api/borrow/${deleteTargetId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || 'Could not delete borrowing record.';
        setActionMsg(errMsg);
        toast.error(errMsg);
        return;
      }
      setSuccessMsg('Borrowing record deleted.');
      toast.success('Borrowing record deleted.');
      await loadAll();
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <h1>List of Borrowing &amp; Return Requests</h1>
        <button type="button" className="btn-primary" onClick={openNew}>
          + New Entry
        </button>
      </div>

      <FeedbackBanner
        error={actionMsg}
        success={successMsg}
        onClear={() => {
          setActionMsg('');
          setSuccessMsg('');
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
        <TableSkeleton cols={7} rows={4} />
      ) : (
        <div className="table-wrap">
          <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Issue Date</th>
              <th>Reference Code</th>
              <th>Member / School</th>
              <th>Book Title</th>
              <th>Schedule Info</th>
              <th>Status</th>
              {user.type <= 2 && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {paginated.length === 0 ? (
              <tr>
                <td colSpan={user.type <= 2 ? 8 : 7} style={{ textAlign: 'center', color: '#6b7280' }}>
                  No borrowing requests found.
                </td>
              </tr>
            ) : (
              paginated.map((r, idx) => (
                <tr
                  key={r.id}
                  className="row-animate"
                  style={{ ['--row-idx' as string]: idx }}
                >
                  <td>{(page - 1) * perPage + idx + 1}</td>
                  <td>{r.issue_date}</td>
                  <td>
                    <strong>{r.ref_code}</strong>
                  </td>
                  <td>{r.member_name}</td>
                  <td>{r.book_title}</td>
                  <td>
                    {r.status === 2 && r.return_date ? (
                      <>
                        Returned: <strong>{r.return_date}</strong>
                      </>
                    ) : (
                      <>
                        Due Date: <strong>{r.due_date}</strong>
                      </>
                    )}
                    <br />
                    Institution: {r.institution}
                  </td>
                  <td>{statusBadge(r.status)}</td>
                  {user.type <= 2 && (
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {r.status === 0 && (
                        <button
                          type="button"
                          className="btn-sm btn-ok"
                          onClick={() => quickStatus(r.id, 1)}
                        >
                          Issue
                        </button>
                      )}
                      {(r.status === 1 || r.status === 3) && (
                        <button
                          type="button"
                          className="btn-sm btn-ok"
                          onClick={() => quickStatus(r.id, 2)}
                        >
                          Return
                        </button>
                      )}
                      <button type="button" className="btn-sm btn-edit" onClick={() => openEdit(r)}>
                        Edit
                      </button>
                      {user.type === 1 && (
                        <button
                          type="button"
                          className="btn-sm btn-del"
                          onClick={() => setDeleteTargetId(r.id)}
                        >
                          Delete
                        </button>
                      )}
                    </td>
                  )}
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
        title="Delete Borrow Record"
        message="Delete this borrowing record? Any active issued copy will be returned to available inventory."
        busy={deleteBusy}
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
      />

      <AnimatedModal
        open={modalOpen}
        title={editing ? 'Update Borrow Request' : 'New Book Borrowing Request'}
        onClose={() => setModalOpen(false)}
        busy={saving}
      >
        <form onSubmit={handleSave}>
            {error && <div className="alert-err">{error}</div>}
            <div className="form-group">
              <label>Member / School Name</label>
              <input
                className="form-input"
                required
                value={form.member_name}
                onChange={(e) => setForm({ ...form, member_name: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Institution / Community</label>
              <input
                className="form-input"
                required
                value={form.institution}
                onChange={(e) => setForm({ ...form, institution: e.target.value })}
              />
            </div>
            {!editing && (
              <div className="form-group">
                <label>Select Book</label>
                <select
                  className="form-input"
                  required
                  value={form.book_id}
                  onChange={(e) => setForm({ ...form, book_id: e.target.value })}
                >
                  <option value="">Choose Book</option>
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} (Available: {b.available_copies})
                    </option>
                  ))}
                </select>
              </div>
            )}
            <div className="form-group">
              <label>Issue Date</label>
              <input
                className="form-input"
                type="date"
                required
                value={form.issue_date}
                onChange={(e) => setForm({ ...form, issue_date: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Due Date</label>
              <input
                className="form-input"
                type="date"
                required
                value={form.due_date}
                onChange={(e) => setForm({ ...form, due_date: e.target.value })}
              />
            </div>
            {user.type <= 2 && (
              <div className="form-group">
                <label>Status</label>
                <select
                  className="form-input"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: Number(e.target.value) })}
                >
                  <option value={0}>Pending</option>
                  <option value={1}>Issued</option>
                  <option value={2}>Returned</option>
                  <option value={3}>Overdue</option>
                </select>
              </div>
            )}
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

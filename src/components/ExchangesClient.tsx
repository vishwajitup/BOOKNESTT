'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import { useToast } from './ToastProvider';

interface Exchange {
  id: number;
  exchange_code: string;
  offered_book_id: number;
  offered_book_title: string;
  requested_book_id: number;
  requested_book_title: string;
  requester_name: string;
  partner_name: string;
  status: number;
  exchange_date: string;
}

interface BookOpt {
  id: number;
  title: string;
}

function exchangeBadge(status: number) {
  if (status === 1) return <span className="badge badge-green">Completed</span>;
  if (status === 2) return <span className="badge badge-slate">Cancelled</span>;
  return <span className="badge badge-amber">Proposed</span>;
}

export default function ExchangesClient({ user }: { user: SessionUser }) {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [books, setBooks] = useState<BookOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Exchange | null>(null);
  const [form, setForm] = useState({
    offered_book_id: '',
    requested_book_id: '',
    requester_name: user.name,
    partner_name: '',
    status: 0,
    exchange_date: new Date().toISOString().slice(0, 10),
  });
  const [error, setError] = useState('');
  const [bannerErr, setBannerErr] = useState('');
  const [bannerOk, setBannerOk] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  async function loadAll() {
    const [exRes, bkRes] = await Promise.all([fetch('/api/exchanges'), fetch('/api/books')]);
    const exJson = await exRes.json();
    const bkJson = await bkRes.json();
    setExchanges(exJson.exchanges || []);
    setBooks(bkJson.books || []);
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return exchanges;
    return exchanges.filter(
      (ex) =>
        ex.exchange_code.toLowerCase().includes(q) ||
        ex.offered_book_title.toLowerCase().includes(q) ||
        ex.requested_book_title.toLowerCase().includes(q) ||
        ex.requester_name.toLowerCase().includes(q) ||
        ex.partner_name.toLowerCase().includes(q)
    );
  }, [exchanges, search]);

  const paginated = useMemo(() => {
    const start = (page - 1) * perPage;
    return filtered.slice(start, start + perPage);
  }, [filtered, page, perPage]);

  function openNew() {
    setEditing(null);
    setForm({
      offered_book_id: books[0]?.id ? String(books[0].id) : '',
      requested_book_id: books[1]?.id ? String(books[1].id) : books[0]?.id ? String(books[0].id) : '',
      requester_name: user.type >= 3 ? user.name : '',
      partner_name: '',
      status: 0,
      exchange_date: new Date().toISOString().slice(0, 10),
    });
    setError('');
    setModalOpen(true);
  }

  function openEdit(ex: Exchange) {
    setEditing(ex);
    setForm({
      offered_book_id: String(ex.offered_book_id),
      requested_book_id: String(ex.requested_book_id),
      requester_name: ex.requester_name,
      partner_name: ex.partner_name,
      status: ex.status,
      exchange_date: ex.exchange_date,
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const url = editing ? `/api/exchanges/${editing.id}` : '/api/exchanges';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          offered_book_id: Number(form.offered_book_id),
          requested_book_id: Number(form.requested_book_id),
          status: Number(form.status),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save book exchange.');
        setSaving(false);
        return;
      }
      setModalOpen(false);
      setBannerErr('');
      const okMsg = editing ? 'Exchange updated.' : 'Book exchange recorded.';
      setBannerOk(okMsg);
      toast.success(okMsg);
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function quickStatus(id: number, status: number) {
    setBannerErr('');
    setBannerOk('');
    const res = await fetch(`/api/exchanges/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errMsg = data.error || 'Could not update exchange status.';
      setBannerErr(errMsg);
      toast.error(errMsg);
      return;
    }
    setBannerOk('Exchange marked as completed.');
    toast.success('Exchange marked as completed.');
    await loadAll();
  }

  async function confirmDelete() {
    if (!deleteTargetId) return;
    setDeleteBusy(true);
    setBannerErr('');
    try {
      const res = await fetch(`/api/exchanges/${deleteTargetId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || 'Could not delete exchange entry.';
        setBannerErr(errMsg);
        toast.error(errMsg);
        return;
      }
      setBannerOk('Book exchange entry deleted.');
      toast.success('Book exchange entry deleted.');
      await loadAll();
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <h1>List of Book Exchange Activities</h1>
        <button type="button" className="btn-primary" onClick={openNew}>
          + New Entry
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
        <TableSkeleton cols={7} rows={3} />
      ) : (
        <div className="table-wrap">
          <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Date</th>
              <th>Exchange Code</th>
              <th>Offered Book</th>
              <th>Requested Book</th>
              <th>Participants</th>
              <th>Status</th>
              {user.type <= 2 && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {paginated.length === 0 ? (
              <tr>
                <td colSpan={user.type <= 2 ? 8 : 7} style={{ textAlign: 'center', color: '#6b7280' }}>
                  No book exchanges found.
                </td>
              </tr>
            ) : (
              paginated.map((ex, idx) => (
                <tr
                  key={ex.id}
                  className="row-animate"
                  style={{ ['--row-idx' as string]: idx }}
                >
                  <td>{(page - 1) * perPage + idx + 1}</td>
                  <td>{ex.exchange_date}</td>
                  <td>
                    <strong>{ex.exchange_code}</strong>
                  </td>
                  <td>{ex.offered_book_title}</td>
                  <td>{ex.requested_book_title}</td>
                  <td>
                    Requester: <strong>{ex.requester_name}</strong>
                    <br />
                    Partner: <strong>{ex.partner_name}</strong>
                  </td>
                  <td>{exchangeBadge(ex.status)}</td>
                  {user.type <= 2 && (
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {ex.status === 0 && (
                        <button
                          type="button"
                          className="btn-sm btn-ok"
                          onClick={() => quickStatus(ex.id, 1)}
                        >
                          Complete
                        </button>
                      )}
                      <button type="button" className="btn-sm btn-edit" onClick={() => openEdit(ex)}>
                        Edit
                      </button>
                      {user.type === 1 && (
                        <button
                          type="button"
                          className="btn-sm btn-del"
                          onClick={() => setDeleteTargetId(ex.id)}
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
        title="Delete Book Exchange"
        message="Are you sure you want to delete this book exchange entry?"
        busy={deleteBusy}
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
      />

      <AnimatedModal
        open={modalOpen}
        title={editing ? 'Edit Book Exchange' : 'Propose New Book Exchange'}
        onClose={() => setModalOpen(false)}
        busy={saving}
      >
        <form onSubmit={handleSave}>
            {error && <div className="alert-err">{error}</div>}
            <div className="form-group">
              <label>Offered Book</label>
              <select
                className="form-input"
                required
                value={form.offered_book_id}
                onChange={(e) => setForm({ ...form, offered_book_id: e.target.value })}
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label>Requested Book</label>
              <select
                className="form-input"
                required
                value={form.requested_book_id}
                onChange={(e) => setForm({ ...form, requested_book_id: e.target.value })}
              >
                {books.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label>Requester (Member / School)</label>
              <input
                className="form-input"
                required
                value={form.requester_name}
                onChange={(e) => setForm({ ...form, requester_name: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Exchange Partner (Member / School)</label>
              <input
                className="form-input"
                required
                value={form.partner_name}
                onChange={(e) => setForm({ ...form, partner_name: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Exchange Date</label>
              <input
                className="form-input"
                type="date"
                required
                value={form.exchange_date}
                onChange={(e) => setForm({ ...form, exchange_date: e.target.value })}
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
                  <option value={0}>Proposed</option>
                  <option value={1}>Completed</option>
                  <option value={2}>Cancelled</option>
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

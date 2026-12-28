'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Loader2, RotateCw } from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import AnimatedNumber from './AnimatedNumber';
import { useToast } from './ToastProvider';
import { SlidePanel, SlideTabs, SwipeActionCard } from './SwipeMotion';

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

type ExchangeFilter = 'all' | '0' | '1' | '2';

function exchangeBadge(status: number) {
  if (status === 1) return <span className="badge badge-green">Completed</span>;
  if (status === 2) return <span className="badge badge-slate">Cancelled</span>;
  return <span className="badge badge-amber">Proposed</span>;
}

export default function ExchangesClient({ user }: { user: SessionUser }) {
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [books, setBooks] = useState<BookOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');

  const [statusFilter, setStatusFilter] = useState<ExchangeFilter>('all');
  const [filterDir, setFilterDir] = useState<1 | -1>(1);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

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
  const [rowBusyId, setRowBusyId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const loadAll = useCallback(async () => {
    setLoadErr('');
    try {
      const [exRes, bkRes] = await Promise.all([
        fetch('/api/exchanges', { cache: 'no-store' }),
        fetch('/api/books', { cache: 'no-store' }),
      ]);
      const [exJson, bkJson] = await Promise.all([
        exRes.json().catch(() => ({})),
        bkRes.json().catch(() => ({})),
      ]);
      if (!exRes.ok) throw new Error(exJson.error || 'Failed to load exchanges.');
      if (!bkRes.ok) throw new Error(bkJson.error || 'Failed to load catalog books.');

      setExchanges(exJson.exchanges || []);
      setBooks(bkJson.books || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load exchanges.';
      setLoadErr(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const counts = useMemo(() => {
    const map = { all: exchanges.length, '0': 0, '1': 0, '2': 0 };
    for (const ex of exchanges) {
      const key = String(ex.status) as '0' | '1' | '2';
      if (key in map) map[key] += 1;
    }
    return map;
  }, [exchanges]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return exchanges.filter((ex) => {
      if (statusFilter !== 'all' && String(ex.status) !== statusFilter) return false;
      if (!q) return true;
      return (
        ex.exchange_code.toLowerCase().includes(q) ||
        ex.offered_book_title.toLowerCase().includes(q) ||
        ex.requested_book_title.toLowerCase().includes(q) ||
        ex.requester_name.toLowerCase().includes(q) ||
        ex.partner_name.toLowerCase().includes(q)
      );
    });
  }, [exchanges, search, statusFilter]);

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
      exchange_date: ex.exchange_date || new Date().toISOString().slice(0, 10),
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.offered_book_id || !form.requested_book_id) {
      setError('Please choose both offered and requested books.');
      return;
    }
    if (form.offered_book_id === form.requested_book_id) {
      setError('Offered book and requested book must be different titles.');
      return;
    }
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to save book exchange.');
        return;
      }
      setModalOpen(false);
      setBannerErr('');
      const okMsg = editing ? 'Exchange updated.' : 'Book exchange recorded.';
      setBannerOk(okMsg);
      toast.success(okMsg);
      await loadAll();
    } catch {
      setError('Network error while saving book exchange.');
    } finally {
      setSaving(false);
    }
  }

  async function quickStatus(id: number, status: number) {
    if (rowBusyId === id) return;
    setRowBusyId(id);
    setBannerErr('');
    setBannerOk('');
    try {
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
      const okMsg = status === 1 ? 'Exchange marked as completed.' : 'Exchange cancelled.';
      setBannerOk(okMsg);
      toast.success(okMsg);
      await loadAll();
    } catch {
      setBannerErr('Network error while updating exchange status.');
      toast.error('Network error while updating exchange status.');
    } finally {
      setRowBusyId(null);
    }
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
    } catch {
      setBannerErr('Network error while deleting exchange.');
      toast.error('Network error while deleting exchange.');
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <h1>List of Book Exchange Activities</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadAll()}
            title="Refresh exchanges"
          >
            <RotateCw size={14} />
          </button>
          <button type="button" className="btn-primary" onClick={openNew}>
            + New Entry
          </button>
        </div>
      </div>

      {!loading && (
        <div className="workspace-summary-strip">
          {[
            { id: 'all' as ExchangeFilter, label: 'Total Swaps', val: counts.all, badge: 'badge-slate' },
            { id: '0' as ExchangeFilter, label: 'Proposed', val: counts['0'], badge: 'badge-amber' },
            { id: '1' as ExchangeFilter, label: 'Completed', val: counts['1'], badge: 'badge-green' },
            { id: '2' as ExchangeFilter, label: 'Cancelled', val: counts['2'], badge: 'badge-slate' },
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`summary-pill-card ${statusFilter === pill.id ? 'is-active' : ''}`}
              onClick={() => {
                setFilterDir(1);
                setStatusFilter(pill.id);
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
          ariaLabel="Filter exchanges by status"
          variant="navy"
          activeId={statusFilter}
          onChange={(next, dir) => {
            setFilterDir(dir);
            setStatusFilter(next);
            setPage(1);
          }}
          tabs={[
            { id: 'all', label: 'All', badge: counts.all },
            { id: '0', label: 'Proposed', badge: counts['0'] },
            { id: '1', label: 'Completed', badge: counts['1'] },
            { id: '2', label: 'Cancelled', badge: counts['2'] },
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
        searchPlaceholder="Search exchange code, book, member..."
      />

      {loading ? (
        <TableSkeleton cols={user.type <= 2 ? 8 : 7} rows={3} />
      ) : (
        <SlidePanel slideKey={`${statusFilter}-${viewMode}`} direction={filterDir}>
          {viewMode === 'table' ? (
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
                      <td colSpan={user.type <= 2 ? 8 : 7} className="empty-state-cell">
                        No book exchanges found.
                      </td>
                    </tr>
                  ) : (
                    paginated.map((ex, idx) => {
                      const busy = rowBusyId === ex.id;
                      return (
                        <tr
                          key={ex.id}
                          className="row-animate"
                          style={{ ['--row-idx' as string]: idx }}
                        >
                          <td>{(page - 1) * perPage + idx + 1}</td>
                          <td>{ex.exchange_date || '—'}</td>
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
                                <>
                                  <button
                                    type="button"
                                    className="btn-sm btn-ok"
                                    disabled={busy}
                                    onClick={() => quickStatus(ex.id, 1)}
                                  >
                                    Complete
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-sm btn-del"
                                    disabled={busy}
                                    onClick={() => quickStatus(ex.id, 2)}
                                  >
                                    Cancel
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                className="btn-sm btn-edit"
                                disabled={busy}
                                onClick={() => openEdit(ex)}
                              >
                                Edit
                              </button>
                              {user.type === 1 && (
                                <button
                                  type="button"
                                  className="btn-sm btn-del"
                                  disabled={busy}
                                  onClick={() => setDeleteTargetId(ex.id)}
                                >
                                  Delete
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : paginated.length === 0 ? (
            <div className="empty-state-cell">No book exchanges found.</div>
          ) : (
            <div className="cards-grid-3">
              {paginated.map((ex) => {
                const canDecide = user.type <= 2 && ex.status === 0;
                return (
                  <SwipeActionCard
                    key={ex.id}
                    disabled={rowBusyId === ex.id}
                    onSwipeRight={canDecide ? () => quickStatus(ex.id, 1) : undefined}
                    rightLabel="Complete →"
                    rightTone="green"
                    onSwipeLeft={canDecide ? () => quickStatus(ex.id, 2) : undefined}
                    leftLabel="← Cancel"
                    leftTone="red"
                  >
                    <div className="record-card-top">
                      <div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: '#0e7490' }}>
                          {ex.exchange_code}
                        </div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>
                          {ex.exchange_date || '—'}
                        </div>
                      </div>
                      {exchangeBadge(ex.status)}
                    </div>

                    <div
                      style={{
                        background: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        borderRadius: 9,
                        padding: '9px 11px',
                        fontSize: 12.5,
                      }}
                    >
                      <div style={{ fontWeight: 700, color: '#132a46' }}>
                        {ex.offered_book_title}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                          color: '#0e9aa7',
                          fontSize: 11,
                          fontWeight: 700,
                          margin: '3px 0',
                        }}
                      >
                        <ArrowRight size={12} /> Swaps for
                      </div>
                      <div style={{ fontWeight: 700, color: '#132a46' }}>
                        {ex.requested_book_title}
                      </div>
                    </div>

                    <div className="record-card-meta">
                      Requester: <strong>{ex.requester_name}</strong> · Partner:{' '}
                      <strong>{ex.partner_name}</strong>
                    </div>

                    {user.type <= 2 && (
                      <div className="record-card-actions">
                        {canDecide && (
                          <>
                            <button
                              type="button"
                              className="btn-sm btn-ok"
                              disabled={rowBusyId === ex.id}
                              onClick={() => quickStatus(ex.id, 1)}
                            >
                              Complete
                            </button>
                            <button
                              type="button"
                              className="btn-sm btn-del"
                              disabled={rowBusyId === ex.id}
                              onClick={() => quickStatus(ex.id, 2)}
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="btn-sm btn-edit"
                          onClick={() => openEdit(ex)}
                        >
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
                      </div>
                    )}
                  </SwipeActionCard>
                );
              })}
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
              <option value="">Choose Offered Book</option>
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
              <option value="">Choose Requested Book</option>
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

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, RotateCw } from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import AnimatedNumber from './AnimatedNumber';
import { useToast } from './ToastProvider';
import { SlideDrawer, SlidePanel, SlideTabs, SwipeActionCard } from './SwipeMotion';

interface BorrowRequest {
  id: number;
  ref_code: string;
  member_name: string;
  institution: string;
  book_id: number;
  book_title: string;
  available_copies: number;
  issue_date: string | null;
  due_date: string | null;
  return_date: string | null;
  status: number;
}

interface BookOpt {
  id: number;
  title: string;
  available_copies: number;
}

type StatusFilter = 'all' | '0' | '1' | '3' | '2';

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
  const [loadErr, setLoadErr] = useState('');

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [filterDir, setFilterDir] = useState<1 | -1>(1);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  const [search, setSearch] = useState('');
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BorrowRequest | null>(null);
  const [inspectRow, setInspectRow] = useState<BorrowRequest | null>(null);
  const [form, setForm] = useState({
    member_name: user.name,
    institution: user.institution || 'Community Reader',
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
  const [rowBusyId, setRowBusyId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const loadAll = useCallback(async () => {
    setLoadErr('');
    try {
      const [brRes, bkRes] = await Promise.all([
        fetch('/api/borrow', { cache: 'no-store' }),
        fetch('/api/books', { cache: 'no-store' }),
      ]);
      const [brJson, bkJson] = await Promise.all([
        brRes.json().catch(() => ({})),
        bkRes.json().catch(() => ({})),
      ]);
      if (!brRes.ok) throw new Error(brJson.error || 'Failed to load borrowing requests.');
      if (!bkRes.ok) throw new Error(bkJson.error || 'Failed to load books catalog.');

      setRequests(brJson.borrow_requests || []);
      setBooks(bkJson.books || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load borrowing records.';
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
    const map = { all: requests.length, '0': 0, '1': 0, '2': 0, '3': 0 };
    for (const r of requests) {
      const key = String(r.status) as '0' | '1' | '2' | '3';
      if (key in map) map[key] += 1;
    }
    return map;
  }, [requests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== 'all' && String(r.status) !== statusFilter) return false;
      if (!q) return true;
      return (
        r.ref_code.toLowerCase().includes(q) ||
        r.member_name.toLowerCase().includes(q) ||
        r.institution.toLowerCase().includes(q) ||
        r.book_title.toLowerCase().includes(q)
      );
    });
  }, [requests, search, statusFilter]);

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
      issue_date: r.issue_date || new Date().toISOString().slice(0, 10),
      due_date:
        r.due_date || new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString().slice(0, 10),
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to save borrow request.');
        return;
      }
      const msg = editing ? 'Borrowing request updated.' : 'Borrowing request submitted.';
      setModalOpen(false);
      setActionMsg('');
      setSuccessMsg(msg);
      toast.success(msg);
      await loadAll();
    } catch {
      setError('Network error while saving borrow request.');
    } finally {
      setSaving(false);
    }
  }

  async function quickStatus(id: number, status: number) {
    if (rowBusyId === id) return;
    setRowBusyId(id);
    setActionMsg('');
    setSuccessMsg('');
    try {
      const res = await fetch(`/api/borrow/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || 'Could not update status.';
        setActionMsg(errMsg);
        toast.error(errMsg);
        return;
      }
      const okMsg =
        status === 1
          ? 'Book marked as Issued.'
          : status === 3
            ? 'Borrowing marked as Overdue.'
            : 'Book marked as Returned and stock restored.';
      setSuccessMsg(okMsg);
      toast.success(okMsg);
      await loadAll();
    } catch {
      setActionMsg('Network error while updating borrowing status.');
      toast.error('Network error while updating borrowing status.');
    } finally {
      setRowBusyId(null);
    }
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
    } catch {
      setActionMsg('Network error while deleting record.');
      toast.error('Network error while deleting record.');
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="panel">
      <div className="panel-header">
        <h1>List of Borrowing &amp; Return Requests</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadAll()}
            title="Refresh borrowing requests"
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
            { id: 'all' as StatusFilter, label: 'Total Requests', val: counts.all, badge: 'badge-slate' },
            { id: '0' as StatusFilter, label: 'Pending Approval', val: counts['0'], badge: 'badge-amber' },
            { id: '1' as StatusFilter, label: 'Currently Issued', val: counts['1'], badge: 'badge-blue' },
            { id: '3' as StatusFilter, label: 'Overdue', val: counts['3'], badge: 'badge-red' },
            { id: '2' as StatusFilter, label: 'Returned', val: counts['2'], badge: 'badge-green' },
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
              <span className={`badge ${pill.badge}`}>{pill.id === 'all' ? 'All' : pill.label.split(' ')[0]}</span>
            </button>
          ))}
        </div>
      )}

      <div style={{ marginBottom: 14 }}>
        <SlideTabs
          ariaLabel="Filter borrowing requests by status"
          variant="navy"
          activeId={statusFilter}
          onChange={(next, dir) => {
            setFilterDir(dir);
            setStatusFilter(next);
            setPage(1);
          }}
          tabs={[
            { id: 'all', label: 'All', badge: counts.all },
            { id: '0', label: 'Pending', badge: counts['0'] },
            { id: '1', label: 'Issued', badge: counts['1'] },
            { id: '3', label: 'Overdue', badge: counts['3'] },
            { id: '2', label: 'Returned', badge: counts['2'] },
          ]}
        />
      </div>

      <FeedbackBanner
        error={loadErr || actionMsg}
        success={successMsg}
        onClear={() => {
          setLoadErr('');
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
        viewMode={viewMode}
        onViewModeChange={setViewMode}
        searchPlaceholder="Search ref code, member, book..."
      />

      {loading ? (
        <TableSkeleton cols={user.type <= 2 ? 8 : 7} rows={4} />
      ) : (
        <SlidePanel slideKey={`${statusFilter}-${viewMode}`} direction={filterDir}>
          {viewMode === 'table' ? (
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
                      <td colSpan={user.type <= 2 ? 8 : 7} className="empty-state-cell">
                        No borrowing requests found.
                      </td>
                    </tr>
                  ) : (
                    paginated.map((r, idx) => {
                      const pastDue = r.status === 1 && r.due_date && r.due_date < todayStr;
                      const busy = rowBusyId === r.id;
                      return (
                        <tr
                          key={r.id}
                          className="row-animate"
                          style={{ ['--row-idx' as string]: idx }}
                        >
                          <td>{(page - 1) * perPage + idx + 1}</td>
                          <td>{r.issue_date || '—'}</td>
                          <td>
                            <button
                              type="button"
                              onClick={() => setInspectRow(r)}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: '#0e7490',
                                fontWeight: 700,
                                cursor: 'pointer',
                                textDecoration: 'underline',
                              }}
                            >
                              {r.ref_code}
                            </button>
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
                                Due Date:{' '}
                                <strong style={{ color: pastDue ? '#dc2626' : undefined }}>
                                  {r.due_date || '—'}
                                </strong>
                                {pastDue && (
                                  <span style={{ color: '#dc2626', fontSize: 11, marginLeft: 5 }}>
                                    (Past due)
                                  </span>
                                )}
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
                                  disabled={busy}
                                  onClick={() => quickStatus(r.id, 1)}
                                >
                                  Issue
                                </button>
                              )}
                              {(r.status === 1 || r.status === 3) && (
                                <button
                                  type="button"
                                  className="btn-sm btn-ok"
                                  disabled={busy}
                                  onClick={() => quickStatus(r.id, 2)}
                                >
                                  Return
                                </button>
                              )}
                              {r.status === 1 && pastDue && (
                                <button
                                  type="button"
                                  className="btn-sm btn-del"
                                  disabled={busy}
                                  onClick={() => quickStatus(r.id, 3)}
                                >
                                  Overdue
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn-sm btn-edit"
                                disabled={busy}
                                onClick={() => openEdit(r)}
                              >
                                Edit
                              </button>
                              {user.type === 1 && (
                                <button
                                  type="button"
                                  className="btn-sm btn-del"
                                  disabled={busy}
                                  onClick={() => setDeleteTargetId(r.id)}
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
            <div className="empty-state-cell">No borrowing requests found.</div>
          ) : (
            <div className="cards-grid-3">
              {paginated.map((r) => {
                const canIssue = user.type <= 2 && r.status === 0;
                const canReturn = user.type <= 2 && (r.status === 1 || r.status === 3);
                return (
                  <SwipeActionCard
                    key={r.id}
                    disabled={rowBusyId === r.id}
                    onSwipeRight={
                      canIssue
                        ? () => quickStatus(r.id, 1)
                        : canReturn
                          ? () => quickStatus(r.id, 2)
                          : undefined
                    }
                    rightLabel={canIssue ? 'Issue Book →' : 'Mark Returned →'}
                    rightTone="green"
                    onSwipeLeft={() => setInspectRow(r)}
                    leftLabel="← Inspect"
                    leftTone="blue"
                  >
                    <div className="record-card-top">
                      <div>
                        <div className="record-card-title">{r.book_title}</div>
                        <div style={{ fontSize: 11.5, fontWeight: 700, color: '#0e7490' }}>
                          {r.ref_code}
                        </div>
                      </div>
                      {statusBadge(r.status)}
                    </div>
                    <div className="record-card-meta">
                      Borrower: <strong>{r.member_name}</strong> ({r.institution})
                      <br />
                      Issued: {r.issue_date || '—'} ·{' '}
                      {r.status === 2 && r.return_date
                        ? `Returned: ${r.return_date}`
                        : `Due: ${r.due_date || '—'}`}
                    </div>
                    <div className="record-card-actions">
                      <button
                        type="button"
                        className="btn-sm btn-edit"
                        onClick={() => setInspectRow(r)}
                      >
                        Details
                      </button>
                      {canIssue && (
                        <button
                          type="button"
                          className="btn-sm btn-ok"
                          disabled={rowBusyId === r.id}
                          onClick={() => quickStatus(r.id, 1)}
                        >
                          Issue
                        </button>
                      )}
                      {canReturn && (
                        <button
                          type="button"
                          className="btn-sm btn-ok"
                          disabled={rowBusyId === r.id}
                          onClick={() => quickStatus(r.id, 2)}
                        >
                          Return
                        </button>
                      )}
                      {user.type <= 2 && (
                        <button
                          type="button"
                          className="btn-sm btn-edit"
                          onClick={() => openEdit(r)}
                        >
                          Edit
                        </button>
                      )}
                    </div>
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
          <div className="form-row-2">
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

      <SlideDrawer
        open={inspectRow !== null}
        onClose={() => setInspectRow(null)}
        title={inspectRow?.ref_code || 'Borrow Request'}
        subtitle={inspectRow?.book_title}
        side="right"
      >
        {inspectRow && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="drawer-kv-grid">
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Borrower</div>
                <div className="drawer-kv-val">{inspectRow.member_name}</div>
              </div>
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Institution</div>
                <div className="drawer-kv-val">{inspectRow.institution || '—'}</div>
              </div>
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Issue Date</div>
                <div className="drawer-kv-val">{inspectRow.issue_date || '—'}</div>
              </div>
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Due / Return</div>
                <div className="drawer-kv-val">
                  {inspectRow.status === 2
                    ? inspectRow.return_date || 'Returned'
                    : inspectRow.due_date || '—'}
                </div>
              </div>
            </div>

            <div className="pipeline-card">
              <div style={{ marginBottom: 10 }}>Status: {statusBadge(inspectRow.status)}</div>
              <div style={{ fontSize: 12.5, color: '#475569' }}>
                Book Copies Available: <strong>{inspectRow.available_copies}</strong>
              </div>
              {user.type <= 2 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                  {inspectRow.status === 0 && (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        quickStatus(inspectRow.id, 1);
                        setInspectRow(null);
                      }}
                    >
                      Issue Book
                    </button>
                  )}
                  {(inspectRow.status === 1 || inspectRow.status === 3) && (
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={() => {
                        quickStatus(inspectRow.id, 2);
                        setInspectRow(null);
                      }}
                    >
                      Mark Returned
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => {
                      const target = inspectRow;
                      setInspectRow(null);
                      openEdit(target);
                    }}
                  >
                    Edit Record
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Loader2, Mail, MapPin, Phone, RotateCw } from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { DONOR_TYPES } from '@/lib/db';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import AnimatedNumber from './AnimatedNumber';
import { useToast } from './ToastProvider';
import { SlidePanel, SlideTabs, SwipeActionCard } from './SwipeMotion';

interface Donor {
  id: number;
  donor_type: string;
  name: string;
  address: string;
  contact: string;
  email: string;
  date_created: string;
  previous_donation: string | null;
  donation_count?: number;
}

const EMPTY_FORM = {
  donor_type: DONOR_TYPES[0] as string,
  name: '',
  address: '',
  contact: '',
  email: '',
};

export default function DonorsClient({ user }: { user: SessionUser }) {
  const [donors, setDonors] = useState<Donor[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');

  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [filterDir, setFilterDir] = useState<1 | -1>(1);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');

  const [search, setSearch] = useState('');
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Donor | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [bannerErr, setBannerErr] = useState('');
  const [bannerOk, setBannerOk] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  const loadDonors = useCallback(async () => {
    setLoadErr('');
    try {
      const res = await fetch('/api/donors', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to load donors.');
      setDonors(data.donors || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load donors.';
      setLoadErr(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadDonors();
  }, [loadDonors]);

  const filterTabs = useMemo(() => {
    const typeCounts = new Map<string, number>();
    for (const d of donors) {
      typeCounts.set(d.donor_type, (typeCounts.get(d.donor_type) ?? 0) + 1);
    }
    const items = [{ id: 'all', label: 'All Donors', badge: donors.length }];
    for (const dt of DONOR_TYPES) {
      items.push({ id: dt, label: dt, badge: typeCounts.get(dt) ?? 0 });
    }
    return items;
  }, [donors]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return donors.filter((d) => {
      if (typeFilter !== 'all' && d.donor_type !== typeFilter) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        d.donor_type.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q) ||
        d.address.toLowerCase().includes(q) ||
        d.contact.toLowerCase().includes(q)
      );
    });
  }, [donors, search, typeFilter]);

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
    setForm(EMPTY_FORM);
    setError('');
    setModalOpen(true);
  }

  function openEdit(d: Donor) {
    setEditing(d);
    setForm({
      donor_type: d.donor_type,
      name: d.name,
      address: d.address,
      contact: d.contact,
      email: d.email,
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const url = editing ? `/api/donors/${editing.id}` : '/api/donors';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to save donor.');
        return;
      }
      setModalOpen(false);
      setBannerErr('');
      const okMsg = editing ? 'Donor record updated.' : 'New donor registered.';
      setBannerOk(okMsg);
      toast.success(okMsg);
      await loadDonors();
    } catch {
      setError('Network error while saving donor record.');
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTargetId) return;
    setDeleteBusy(true);
    setBannerErr('');
    try {
      const res = await fetch(`/api/donors/${deleteTargetId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || 'Could not delete donor.';
        setBannerErr(errMsg);
        toast.error(errMsg);
        return;
      }
      setBannerOk('Donor record deleted.');
      toast.success('Donor record deleted.');
      await loadDonors();
    } catch {
      setBannerErr('Network error while deleting donor.');
      toast.error('Network error while deleting donor.');
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <h1>List of Book Donors</h1>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadDonors()}
            title="Refresh donors"
          >
            <RotateCw size={14} />
          </button>
          {user.type <= 2 && (
            <button type="button" className="btn-primary" onClick={openNew}>
              + New Entry
            </button>
          )}
        </div>
      </div>

      {!loading && (
        <div className="workspace-summary-strip">
          {filterTabs.map((pill) => (
            <button
              key={pill.id}
              type="button"
              className={`summary-pill-card ${typeFilter === pill.id ? 'is-active' : ''}`}
              onClick={() => {
                setFilterDir(1);
                setTypeFilter(pill.id);
                setPage(1);
              }}
            >
              <div>
                <div className="summary-pill-label">{pill.label}</div>
                <div className="summary-pill-val">
                  <AnimatedNumber value={pill.badge} />
                </div>
              </div>
              <span className="badge badge-blue">
                {pill.id === 'all' ? 'All' : pill.label.split(' ')[0]}
              </span>
            </button>
          ))}
        </div>
      )}

      <div style={{ marginBottom: 14 }}>
        <SlideTabs
          ariaLabel="Filter donors by donor type"
          variant="navy"
          activeId={typeFilter}
          onChange={(next, dir) => {
            setFilterDir(dir);
            setTypeFilter(next);
            setPage(1);
          }}
          tabs={filterTabs}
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
        searchPlaceholder="Search donor, email, phone, address..."
      />

      {loading ? (
        <TableSkeleton cols={6} rows={4} />
      ) : (
        <SlidePanel slideKey={`${typeFilter}-${viewMode}`} direction={filterDir}>
          {viewMode === 'table' ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Donor</th>
                    <th>Donor Type</th>
                    <th>Information</th>
                    <th>Previous Donation</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {paginated.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="empty-state-cell">
                        No donors found.
                      </td>
                    </tr>
                  ) : (
                    paginated.map((d, idx) => (
                      <tr
                        key={d.id}
                        className="row-animate"
                        style={{ ['--row-idx' as string]: idx }}
                      >
                        <td>{(page - 1) * perPage + idx + 1}</td>
                        <td>
                          <strong>{d.name}</strong>
                          {typeof d.donation_count === 'number' && (
                            <div style={{ fontSize: 11.5, color: '#64748b' }}>
                              {d.donation_count} donation{d.donation_count === 1 ? '' : 's'}
                            </div>
                          )}
                        </td>
                        <td>
                          <span className="badge badge-blue">{d.donor_type}</span>
                        </td>
                        <td>
                          Email: {d.email}
                          <br />
                          Contact #: {d.contact}
                          <br />
                          Address: {d.address}
                        </td>
                        <td>{d.previous_donation || d.date_created}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn-sm btn-edit"
                            onClick={() => openEdit(d)}
                          >
                            Edit
                          </button>
                          {user.type === 1 && (
                            <button
                              type="button"
                              className="btn-sm btn-del"
                              onClick={() => setDeleteTargetId(d.id)}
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
            <div className="empty-state-cell">No donors found.</div>
          ) : (
            <div className="cards-grid-3">
              {paginated.map((d) => (
                <SwipeActionCard
                  key={d.id}
                  onSwipeLeft={() => openEdit(d)}
                  leftLabel="Edit Donor"
                  leftTone="blue"
                >
                  <div className="record-card-top">
                    <div>
                      <div className="record-card-title">{d.name}</div>
                      <div style={{ fontSize: 11.5, color: '#64748b' }}>
                        Last donation: {d.previous_donation || d.date_created}
                      </div>
                    </div>
                    <span className="badge badge-blue">{d.donor_type}</span>
                  </div>
                  <div className="record-card-meta">
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Mail size={12} color="#64748b" /> {d.email}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Phone size={12} color="#64748b" /> {d.contact}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                      <MapPin size={12} color="#64748b" /> {d.address}
                    </div>
                  </div>
                  <div className="record-card-actions">
                    <button type="button" className="btn-sm btn-edit" onClick={() => openEdit(d)}>
                      Edit
                    </button>
                    {user.type === 1 && (
                      <button
                        type="button"
                        className="btn-sm btn-del"
                        onClick={() => setDeleteTargetId(d.id)}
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
        title="Delete Donor Record"
        message="Are you sure you want to delete this donor record? Existing donation history links may prevent removal if donations remain linked."
        busy={deleteBusy}
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
      />

      <AnimatedModal
        open={modalOpen}
        title={editing ? 'Edit Book Donor' : 'Register New Book Donor'}
        onClose={() => setModalOpen(false)}
        busy={saving}
      >
        <form onSubmit={handleSave}>
          {error && <div className="alert-err">{error}</div>}
          <div className="form-group">
            <label>Donor Type</label>
            <select
              className="form-input"
              value={form.donor_type}
              onChange={(e) => setForm({ ...form, donor_type: e.target.value })}
            >
              {DONOR_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {dt}
                </option>
              ))}
            </select>
          </div>
          <div className="form-group">
            <label>Donor Name</label>
            <input
              className="form-input"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Email</label>
            <input
              className="form-input"
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Contact Number</label>
            <input
              className="form-input"
              required
              value={form.contact}
              onChange={(e) => setForm({ ...form, contact: e.target.value })}
            />
          </div>
          <div className="form-group">
            <label>Address</label>
            <input
              className="form-input"
              required
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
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

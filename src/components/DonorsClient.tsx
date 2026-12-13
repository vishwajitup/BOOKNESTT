'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import { useToast } from './ToastProvider';

interface Donor {
  id: number;
  donor_type: string;
  name: string;
  address: string;
  contact: string;
  email: string;
  date_created: string;
  previous_donation: string | null;
}

const EMPTY_FORM = {
  donor_type: 'Community Member',
  name: '',
  address: '',
  contact: '',
  email: '',
};

export default function DonorsClient({ user }: { user: SessionUser }) {
  const [donors, setDonors] = useState<Donor[]>([]);
  const [loading, setLoading] = useState(true);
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

  async function loadDonors() {
    const res = await fetch('/api/donors');
    const data = await res.json();
    setDonors(data.donors || []);
    setLoading(false);
  }

  useEffect(() => {
    loadDonors();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return donors;
    return donors.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.donor_type.toLowerCase().includes(q) ||
        d.email.toLowerCase().includes(q) ||
        d.address.toLowerCase().includes(q) ||
        d.contact.toLowerCase().includes(q)
    );
  }, [donors, search]);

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
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save donor.');
        setSaving(false);
        return;
      }
      setModalOpen(false);
      setBannerErr('');
      const okMsg = editing ? 'Donor record updated.' : 'New donor registered.';
      setBannerOk(okMsg);
      toast.success(okMsg);
      await loadDonors();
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
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <h1>List of Book Donors</h1>
        {user.type <= 2 && (
          <button type="button" className="btn-primary" onClick={openNew}>
            + New Entry
          </button>
        )}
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
        <TableSkeleton cols={6} rows={4} />
      ) : (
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
                <td colSpan={6} style={{ textAlign: 'center', color: '#6b7280' }}>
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
                  </td>
                  <td>{d.donor_type}</td>
                  <td>
                    Email: {d.email}
                    <br />
                    Contact #: {d.contact}
                    <br />
                    Address: {d.address}
                  </td>
                  <td>{d.previous_donation || d.date_created}</td>
                  <td>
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
        title="Delete Donor Record"
        message="Are you sure you want to delete this donor record? Existing donation history links will be removed or unlinked."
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
                <option value="Community Member">Community Member</option>
                <option value="School Partner">School Partner</option>
                <option value="Community NGO">Community NGO</option>
                <option value="Alumni">Alumni</option>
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

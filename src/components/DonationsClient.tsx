'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import { useToast } from './ToastProvider';

interface Donation {
  id: number;
  donor_id: number;
  donor_name: string;
  book_id: number;
  book_title: string;
  book_author: string;
  isbn: string;
  category: string;
  book_condition: string;
  quantity: number;
  donation_date: string;
  remarks: string;
}

interface Book {
  id: number;
  isbn: string;
  title: string;
  author: string;
  category: string;
  book_condition: string;
  total_copies: number;
  available_copies: number;
  donor_name: string;
  date_added: string;
}

interface DonorOpt {
  id: number;
  name: string;
}

const CATEGORIES = [
  'Textbooks',
  'Science & Tech',
  'Fiction',
  'Reference',
  "Children's",
  'Competitive Exams',
  'Humanities',
  'Biographies',
];

export default function DonationsClient({
  user,
  initialTab,
  initialCategory,
}: {
  user: SessionUser;
  initialTab: 'donations' | 'catalog';
  initialCategory: string;
}) {
  const [tab, setTab] = useState<'donations' | 'catalog'>(initialTab);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [donors, setDonors] = useState<DonorOpt[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState(initialCategory);
  const [perPage, setPerPage] = useState(10);
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Donation | null>(null);
  const [mode, setMode] = useState<'new_book' | 'existing_book'>('new_book');
  const [form, setForm] = useState({
    donor_id: '',
    book_id: '',
    isbn: '',
    title: '',
    author: '',
    category: 'Textbooks',
    book_condition: 'Good',
    quantity: 1,
    donation_date: new Date().toISOString().slice(0, 10),
    remarks: '',
  });
  const [error, setError] = useState('');
  const [bannerErr, setBannerErr] = useState('');
  const [bannerOk, setBannerOk] = useState('');
  const [deleteTargetId, setDeleteTargetId] = useState<number | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const toast = useToast();

  async function loadAll() {
    const [dnRes, bkRes, drRes] = await Promise.all([
      fetch('/api/donations'),
      fetch('/api/books'),
      fetch('/api/donors'),
    ]);
    const dnJson = await dnRes.json();
    const bkJson = await bkRes.json();
    const drJson = await drRes.json();
    setDonations(dnJson.donations || []);
    setBooks(bkJson.books || []);
    setDonors(drJson.donors || []);
    setLoading(false);
  }

  useEffect(() => {
    loadAll();
  }, []);

  const filteredDonations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return donations;
    return donations.filter(
      (d) =>
        d.donor_name.toLowerCase().includes(q) ||
        d.book_title.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        (d.isbn || '').toLowerCase().includes(q)
    );
  }, [donations, search]);

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        (b.isbn || '').toLowerCase().includes(q)
    );
  }, [books, search]);

  const currentList = tab === 'donations' ? filteredDonations : filteredBooks;
  const paginatedDonations = useMemo(() => {
    const start = (page - 1) * perPage;
    return filteredDonations.slice(start, start + perPage);
  }, [filteredDonations, page, perPage]);

  const paginatedBooks = useMemo(() => {
    const start = (page - 1) * perPage;
    return filteredBooks.slice(start, start + perPage);
  }, [filteredBooks, page, perPage]);

  function openNew() {
    setEditing(null);
    setMode('new_book');
    setForm({
      donor_id: donors[0]?.id ? String(donors[0].id) : '',
      book_id: books[0]?.id ? String(books[0].id) : '',
      isbn: '',
      title: '',
      author: '',
      category: 'Textbooks',
      book_condition: 'Good',
      quantity: 1,
      donation_date: new Date().toISOString().slice(0, 10),
      remarks: '',
    });
    setError('');
    setModalOpen(true);
  }

  function openEdit(d: Donation) {
    setEditing(d);
    setForm({
      donor_id: String(d.donor_id),
      book_id: String(d.book_id),
      isbn: d.isbn || '',
      title: d.book_title,
      author: d.book_author,
      category: d.category,
      book_condition: d.book_condition,
      quantity: d.quantity,
      donation_date: d.donation_date,
      remarks: d.remarks || '',
    });
    setError('');
    setModalOpen(true);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const url = editing ? `/api/donations/${editing.id}` : '/api/donations';
      const method = editing ? 'PATCH' : 'POST';
      const payload = editing
        ? {
            donor_id: Number(form.donor_id),
            quantity: Number(form.quantity),
            donation_date: form.donation_date,
            book_condition: form.book_condition,
            remarks: form.remarks,
          }
        : mode === 'existing_book'
          ? {
              donor_id: Number(form.donor_id),
              book_id: Number(form.book_id),
              quantity: Number(form.quantity),
              donation_date: form.donation_date,
              remarks: form.remarks,
            }
          : {
              donor_id: Number(form.donor_id),
              isbn: form.isbn,
              title: form.title,
              author: form.author,
              category: form.category,
              book_condition: form.book_condition,
              quantity: Number(form.quantity),
              donation_date: form.donation_date,
              remarks: form.remarks,
            };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to save donation.');
        setSaving(false);
        return;
      }
      setModalOpen(false);
      setBannerErr('');
      const okMsg = editing ? 'Donation updated & stock adjusted.' : 'Donation logged into inventory.';
      setBannerOk(okMsg);
      toast.success(okMsg);
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTargetId) return;
    setDeleteBusy(true);
    setBannerErr('');
    try {
      const res = await fetch(`/api/donations/${deleteTargetId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const errMsg = data.error || 'Could not delete donation record.';
        setBannerErr(errMsg);
        toast.error(errMsg);
        return;
      }
      setBannerOk('Donation record deleted and stock adjusted.');
      toast.success('Donation record deleted and stock adjusted.');
      await loadAll();
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="tab-group">
          <h1 style={{ marginRight: 10 }}>
            {tab === 'donations' ? 'List of Book Donations' : 'Book Catalog & Inventory'}
          </h1>
          <button
            type="button"
            className={`tab-btn ${tab === 'donations' ? 'active' : ''}`}
            onClick={() => {
              setTab('donations');
              setPage(1);
            }}
          >
            Donations Log
          </button>
          <button
            type="button"
            className={`tab-btn ${tab === 'catalog' ? 'active' : ''}`}
            onClick={() => {
              setTab('catalog');
              setPage(1);
            }}
          >
            Book Catalog
          </button>
        </div>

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
        <TableSkeleton cols={7} rows={5} />
      ) : tab === 'donations' ? (
        <div key="donations-table" className="table-wrap form-swap-in">
          <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Date</th>
              <th>Donor</th>
              <th>Book Title</th>
              <th>Category</th>
              <th>Copies</th>
              <th>Condition</th>
              {user.type <= 2 && <th>Action</th>}
            </tr>
          </thead>
          <tbody>
            {paginatedDonations.length === 0 ? (
              <tr>
                <td colSpan={user.type <= 2 ? 8 : 7} style={{ textAlign: 'center', color: '#6b7280' }}>
                  No donations found.
                </td>
              </tr>
            ) : (
              paginatedDonations.map((d, idx) => (
                <tr
                  key={d.id}
                  className="row-animate"
                  style={{ ['--row-idx' as string]: idx }}
                >
                  <td>{(page - 1) * perPage + idx + 1}</td>
                  <td>{d.donation_date}</td>
                  <td>
                    <strong>{d.donor_name}</strong>
                  </td>
                  <td>
                    {d.book_title}
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>
                      {d.book_author} {d.isbn ? `· ISBN ${d.isbn}` : ''}
                    </div>
                  </td>
                  <td>{d.category}</td>
                  <td>{d.quantity}</td>
                  <td>{d.book_condition}</td>
                  {user.type <= 2 && (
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
                  )}
                </tr>
              ))
            )}
          </tbody>
          </table>
        </div>
      ) : (
        <div key="catalog-table" className="table-wrap form-swap-in">
          <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Book Title &amp; Author</th>
              <th>ISBN</th>
              <th>Category</th>
              <th>Condition</th>
              <th>Available / Total</th>
              <th>Primary Donor</th>
            </tr>
          </thead>
          <tbody>
            {paginatedBooks.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: '#6b7280' }}>
                  No catalog books match your search.
                </td>
              </tr>
            ) : (
              paginatedBooks.map((b, idx) => (
                <tr
                  key={b.id}
                  className="row-animate"
                  style={{ ['--row-idx' as string]: idx }}
                >
                  <td>{(page - 1) * perPage + idx + 1}</td>
                  <td>
                    <strong>{b.title}</strong>
                    <div style={{ fontSize: 11.5, color: '#64748b' }}>{b.author}</div>
                  </td>
                  <td>{b.isbn || '—'}</td>
                  <td>{b.category}</td>
                  <td>{b.book_condition}</td>
                  <td>
                    <span className={`badge ${b.available_copies > 0 ? 'badge-green' : 'badge-red'}`}>
                      {b.available_copies} / {b.total_copies}
                    </span>
                  </td>
                  <td>{b.donor_name}</td>
                </tr>
              ))
            )}
          </tbody>
          </table>
        </div>
      )}

      <TablePagination
        total={currentList.length}
        page={page}
        perPage={perPage}
        onPageChange={setPage}
      />

      <ConfirmModal
        open={deleteTargetId !== null}
        title="Delete Donation Entry"
        message="Delete this donation entry? Book catalog stock will be reduced accordingly unless copies are currently issued."
        busy={deleteBusy}
        onCancel={() => setDeleteTargetId(null)}
        onConfirm={confirmDelete}
      />

      <AnimatedModal
        open={modalOpen}
        title={editing ? 'Edit Book Donation' : 'Record New Book Donation'}
        onClose={() => setModalOpen(false)}
        busy={saving}
      >
        <form onSubmit={handleSave}>
            {error && <div className="alert-err">{error}</div>}

            {!editing && (
              <div className="tab-group" style={{ marginBottom: 14 }}>
                <button
                  type="button"
                  className={`tab-btn ${mode === 'new_book' ? 'active' : ''}`}
                  onClick={() => setMode('new_book')}
                >
                  New Book Title
                </button>
                <button
                  type="button"
                  className={`tab-btn ${mode === 'existing_book' ? 'active' : ''}`}
                  onClick={() => setMode('existing_book')}
                >
                  Add Copies to Existing Book
                </button>
              </div>
            )}

            <div className="form-group">
              <label>Donor</label>
              <select
                className="form-input"
                required
                value={form.donor_id}
                onChange={(e) => setForm({ ...form, donor_id: e.target.value })}
              >
                <option value="">Select Donor</option>
                {donors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            {!editing && mode === 'existing_book' ? (
              <div className="form-group">
                <label>Existing Book</label>
                <select
                  className="form-input"
                  required
                  value={form.book_id}
                  onChange={(e) => setForm({ ...form, book_id: e.target.value })}
                >
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.title} ({b.category})
                    </option>
                  ))}
                </select>
              </div>
            ) : !editing ? (
              <>
                <div className="form-group">
                  <label>Book Title</label>
                  <input
                    className="form-input"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Author</label>
                  <input
                    className="form-input"
                    required
                    value={form.author}
                    onChange={(e) => setForm({ ...form, author: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>ISBN (optional)</label>
                  <input
                    className="form-input"
                    value={form.isbn}
                    onChange={(e) => setForm({ ...form, isbn: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Category</label>
                  <select
                    className="form-input"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : null}

            <div className="form-group">
              <label>Condition</label>
              <select
                className="form-input"
                value={form.book_condition}
                onChange={(e) => setForm({ ...form, book_condition: e.target.value })}
              >
                <option value="New">New</option>
                <option value="Good">Good</option>
                <option value="Fair">Fair</option>
              </select>
            </div>

            <div className="form-group">
              <label>Copies Donated</label>
              <input
                className="form-input"
                type="number"
                min={1}
                required
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: Number(e.target.value) })}
              />
            </div>

            <div className="form-group">
              <label>Donation Date</label>
              <input
                className="form-input"
                type="date"
                required
                value={form.donation_date}
                onChange={(e) => setForm({ ...form, donation_date: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Remarks</label>
              <input
                className="form-input"
                value={form.remarks}
                onChange={(e) => setForm({ ...form, remarks: e.target.value })}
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

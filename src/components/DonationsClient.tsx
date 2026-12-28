'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BookOpen, Edit3, Layers, Loader2, RotateCw } from 'lucide-react';
import type { SessionUser } from '@/lib/auth';
import { BOOK_CATEGORIES, BOOK_CONDITIONS } from '@/lib/db';
import { TableTopControls, TablePagination } from './DataTableControls';
import { TableSkeleton } from './LoadingSkeleton';
import { ConfirmModal, FeedbackBanner } from './ConfirmDialog';
import AnimatedModal from './Modal';
import AnimatedNumber from './AnimatedNumber';
import { useToast } from './ToastProvider';
import { SlideDrawer, SlidePanel, SlideTabs, SwipeActionCard } from './SwipeMotion';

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
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const [viewMode, setViewMode] = useState<'table' | 'cards'>('table');
  const [donations, setDonations] = useState<Donation[]>([]);
  const [books, setBooks] = useState<Book[]>([]);
  const [donors, setDonors] = useState<DonorOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');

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

  // Catalog Inspector & Metadata Editor Drawer
  const [inspectBook, setInspectBook] = useState<Book | null>(null);
  const [bookForm, setBookForm] = useState({
    title: '',
    author: '',
    isbn: '',
    category: 'Textbooks',
    book_condition: 'Good',
  });
  const [bookSaving, setBookSaving] = useState(false);
  const [bookErr, setBookErr] = useState('');

  const toast = useToast();

  const loadAll = useCallback(async () => {
    setLoadErr('');
    try {
      const [dnRes, bkRes, drRes] = await Promise.all([
        fetch('/api/donations', { cache: 'no-store' }),
        fetch('/api/books', { cache: 'no-store' }),
        fetch('/api/donors', { cache: 'no-store' }),
      ]);
      const [dnJson, bkJson, drJson] = await Promise.all([
        dnRes.json().catch(() => ({})),
        bkRes.json().catch(() => ({})),
        drRes.json().catch(() => ({})),
      ]);

      if (!dnRes.ok) throw new Error(dnJson.error || 'Failed to load donations.');
      if (!bkRes.ok) throw new Error(bkJson.error || 'Failed to load book catalog.');
      if (!drRes.ok) throw new Error(drJson.error || 'Failed to load donors.');

      setDonations(dnJson.donations || []);
      setBooks(bkJson.books || []);
      setDonors(drJson.donors || []);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load donations data.';
      setLoadErr(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const filteredDonations = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return donations;
    return donations.filter(
      (d) =>
        d.donor_name.toLowerCase().includes(q) ||
        d.book_title.toLowerCase().includes(q) ||
        d.book_author.toLowerCase().includes(q) ||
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
        b.donor_name.toLowerCase().includes(q) ||
        (b.isbn || '').toLowerCase().includes(q)
    );
  }, [books, search]);

  const currentList = tab === 'donations' ? filteredDonations : filteredBooks;

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(currentList.length / perPage));
    if (page > maxPage) setPage(maxPage);
  }, [currentList.length, perPage, page]);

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
      book_condition: d.book_condition || 'Good',
      quantity: d.quantity,
      donation_date: d.donation_date,
      remarks: d.remarks || '',
    });
    setError('');
    setModalOpen(true);
  }

  function openBookDrawer(b: Book) {
    setInspectBook(b);
    setBookErr('');
    setBookForm({
      title: b.title,
      author: b.author,
      isbn: b.isbn || '',
      category: b.category,
      book_condition: b.book_condition || 'Good',
    });
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form.donor_id) {
      setError('Please select a registered donor.');
      return;
    }
    if (!editing && mode === 'existing_book' && !form.book_id) {
      setError('Please select an existing catalog book.');
      return;
    }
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
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || 'Failed to save donation.');
        return;
      }
      setModalOpen(false);
      setBannerErr('');
      const okMsg = editing ? 'Donation updated & stock adjusted.' : 'Donation logged into inventory.';
      setBannerOk(okMsg);
      toast.success(okMsg);
      await loadAll();
    } catch {
      setError('Network error while saving donation.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveBookMetadata(e: React.FormEvent) {
    e.preventDefault();
    if (!inspectBook) return;
    setBookSaving(true);
    setBookErr('');
    try {
      const res = await fetch(`/api/books/${inspectBook.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bookForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBookErr(data.error || 'Failed to update book metadata.');
        return;
      }
      toast.success('Book catalog details updated.');
      setInspectBook(null);
      await loadAll();
    } catch {
      setBookErr('Network error while updating book.');
    } finally {
      setBookSaving(false);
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
    } catch {
      setBannerErr('Network error while deleting donation.');
      toast.error('Network error while deleting donation.');
    } finally {
      setDeleteBusy(false);
      setDeleteTargetId(null);
    }
  }

  const totalCatalogCopies = useMemo(
    () => books.reduce((sum, b) => sum + b.total_copies, 0),
    [books]
  );
  const availableCatalogCopies = useMemo(
    () => books.reduce((sum, b) => sum + b.available_copies, 0),
    [books]
  );

  return (
    <div className="panel">
      <div className="panel-header">
        <div className="tab-group">
          <h1 style={{ marginRight: 10 }}>
            {tab === 'donations' ? 'List of Book Donations' : 'Book Catalog & Inventory'}
          </h1>
          <SlideTabs
            ariaLabel="Donations and catalog view"
            variant="navy"
            activeId={tab}
            onChange={(next, dir) => {
              setTabDir(dir);
              setTab(next);
              setPage(1);
            }}
            tabs={[
              {
                id: 'donations',
                label: 'Donations Log',
                badge: donations.length,
                icon: <Layers size={14} />,
              },
              {
                id: 'catalog',
                label: 'Book Catalog',
                badge: books.length,
                icon: <BookOpen size={14} />,
              },
            ]}
          />
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => loadAll()}
            title="Refresh records"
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
          <button
            type="button"
            className={`summary-pill-card ${tab === 'catalog' ? 'is-active' : ''}`}
            onClick={() => {
              setTabDir(1);
              setTab('catalog');
              setPage(1);
            }}
          >
            <div>
              <div className="summary-pill-label">Catalog Titles</div>
              <div className="summary-pill-val">
                <AnimatedNumber value={books.length} />
              </div>
            </div>
            <BookOpen size={20} color="#0e9aa7" />
          </button>
          <button
            type="button"
            className={`summary-pill-card ${tab === 'donations' ? 'is-active' : ''}`}
            onClick={() => {
              setTabDir(-1);
              setTab('donations');
              setPage(1);
            }}
          >
            <div>
              <div className="summary-pill-label">Donations Logged</div>
              <div className="summary-pill-val">
                <AnimatedNumber value={donations.length} />
              </div>
            </div>
            <Layers size={20} color="#0284c7" />
          </button>
          <div className="summary-pill-card" style={{ cursor: 'default' }}>
            <div>
              <div className="summary-pill-label">Copies Available</div>
              <div className="summary-pill-val" style={{ color: '#15803d' }}>
                <AnimatedNumber value={availableCatalogCopies} />
              </div>
            </div>
            <span className="badge badge-green">
              of {totalCatalogCopies}
            </span>
          </div>
        </div>
      )}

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
        searchPlaceholder="Search title, author, ISBN, category..."
      />

      {loading ? (
        <TableSkeleton cols={7} rows={5} />
      ) : (
        <SlidePanel
          slideKey={`${tab}-${viewMode}`}
          direction={tabDir}
          onSwipeLeft={() => {
            if (tab === 'donations') {
              setTabDir(1);
              setTab('catalog');
              setPage(1);
            }
          }}
          onSwipeRight={() => {
            if (tab === 'catalog') {
              setTabDir(-1);
              setTab('donations');
              setPage(1);
            }
          }}
        >
          {tab === 'donations' ? (
            viewMode === 'table' ? (
              <div className="table-wrap">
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
                        <td colSpan={user.type <= 2 ? 8 : 7} className="empty-state-cell">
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
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : paginatedDonations.length === 0 ? (
              <div className="empty-state-cell">No donations found.</div>
            ) : (
              <div className="cards-grid-3">
                {paginatedDonations.map((d) => (
                  <SwipeActionCard
                    key={d.id}
                    onSwipeLeft={user.type <= 2 ? () => openEdit(d) : undefined}
                    leftLabel="Edit Donation"
                    leftTone="blue"
                  >
                    <div className="record-card-top">
                      <div>
                        <div className="record-card-title">{d.book_title}</div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>{d.book_author}</div>
                      </div>
                      <span className="badge badge-blue">+{d.quantity}</span>
                    </div>
                    <div className="record-card-meta">
                      Donor: <strong>{d.donor_name}</strong>
                      <br />
                      Category: {d.category} · {d.book_condition}
                      <br />
                      Date: {d.donation_date}
                    </div>
                    {user.type <= 2 && (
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
                    )}
                  </SwipeActionCard>
                ))}
              </div>
            )
          ) : viewMode === 'table' ? (
            <div className="table-wrap">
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
                    <th>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {paginatedBooks.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="empty-state-cell">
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
                          <span
                            className={`badge ${b.available_copies > 0 ? 'badge-green' : 'badge-red'}`}
                          >
                            {b.available_copies} / {b.total_copies}
                          </span>
                        </td>
                        <td>{b.donor_name}</td>
                        <td>
                          <button
                            type="button"
                            className="btn-sm btn-edit"
                            style={{ marginRight: 0 }}
                            onClick={() => openBookDrawer(b)}
                          >
                            {user.type <= 2 ? 'Inspect / Edit' : 'Inspect'}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : paginatedBooks.length === 0 ? (
            <div className="empty-state-cell">No catalog books match your search.</div>
          ) : (
            <div className="cards-grid-3">
              {paginatedBooks.map((b) => {
                const availPct =
                  b.total_copies > 0 ? Math.round((b.available_copies / b.total_copies) * 100) : 0;
                return (
                  <SwipeActionCard
                    key={b.id}
                    onSwipeLeft={() => openBookDrawer(b)}
                    leftLabel="Inspect Book"
                    leftTone="blue"
                  >
                    <div className="record-card-top">
                      <div>
                        <div className="record-card-title">{b.title}</div>
                        <div style={{ fontSize: 12, color: '#64748b' }}>{b.author}</div>
                      </div>
                      <span
                        className={`badge ${b.available_copies > 0 ? 'badge-green' : 'badge-red'}`}
                      >
                        {b.available_copies} / {b.total_copies}
                      </span>
                    </div>
                    <div className="record-card-meta">
                      {b.category} · {b.book_condition}
                      <br />
                      ISBN: {b.isbn || '—'} · Donor: {b.donor_name}
                      <div className="book-stock-bar">
                        <div
                          className="book-stock-fill"
                          style={{
                            width: `${availPct}%`,
                            background: b.available_copies > 0 ? '#16a34a' : '#dc2626',
                          }}
                        />
                      </div>
                    </div>
                    <div className="record-card-actions">
                      <button
                        type="button"
                        className="btn-sm btn-edit"
                        onClick={() => openBookDrawer(b)}
                      >
                        {user.type <= 2 ? 'Inspect / Edit' : 'Inspect Details'}
                      </button>
                    </div>
                  </SwipeActionCard>
                );
              })}
            </div>
          )}
        </SlidePanel>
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
            <div style={{ marginBottom: 14 }}>
              <SlideTabs
                ariaLabel="Donation target book mode"
                variant="navy"
                fullWidth
                activeId={mode}
                onChange={(next) => setMode(next)}
                tabs={[
                  { id: 'new_book', label: 'New Book Title' },
                  { id: 'existing_book', label: 'Add Copies to Existing Book' },
                ]}
              />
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
                <option value="">Choose Existing Book</option>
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
                  {BOOK_CATEGORIES.map((c) => (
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
              {BOOK_CONDITIONS.map((cond) => (
                <option key={cond} value={cond}>
                  {cond}
                </option>
              ))}
            </select>
          </div>

          <div className="form-group">
            <label>Copies Donated</label>
            <input
              className="form-input"
              type="number"
              min={1}
              max={500}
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

      <SlideDrawer
        open={inspectBook !== null}
        onClose={() => setInspectBook(null)}
        title={inspectBook?.title || 'Book Catalog Details'}
        subtitle={inspectBook ? `by ${inspectBook.author}` : undefined}
        side="right"
      >
        {inspectBook && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="drawer-kv-grid">
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Available / Total</div>
                <div className="drawer-kv-val">
                  {inspectBook.available_copies} / {inspectBook.total_copies}
                </div>
              </div>
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Primary Donor</div>
                <div className="drawer-kv-val">{inspectBook.donor_name}</div>
              </div>
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Category</div>
                <div className="drawer-kv-val">{inspectBook.category}</div>
              </div>
              <div className="drawer-kv-box">
                <div className="drawer-kv-label">Added</div>
                <div className="drawer-kv-val">{inspectBook.date_added || '—'}</div>
              </div>
            </div>

            {user.type <= 2 && (
              <form onSubmit={handleSaveBookMetadata} className="pipeline-card">
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 800,
                    color: '#132a46',
                    marginBottom: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Edit3 size={14} color="#0e9aa7" /> Edit Catalog Metadata
                </div>
                {bookErr && <div className="alert-err">{bookErr}</div>}
                <div className="form-group">
                  <label>Title</label>
                  <input
                    className="form-input"
                    required
                    value={bookForm.title}
                    onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>Author</label>
                  <input
                    className="form-input"
                    required
                    value={bookForm.author}
                    onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })}
                  />
                </div>
                <div className="form-group">
                  <label>ISBN</label>
                  <input
                    className="form-input"
                    value={bookForm.isbn}
                    onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })}
                  />
                </div>
                <div className="form-row-2">
                  <div className="form-group">
                    <label>Category</label>
                    <select
                      className="form-input"
                      value={bookForm.category}
                      onChange={(e) => setBookForm({ ...bookForm, category: e.target.value })}
                    >
                      {BOOK_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Condition</label>
                    <select
                      className="form-input"
                      value={bookForm.book_condition}
                      onChange={(e) =>
                        setBookForm({ ...bookForm, book_condition: e.target.value })
                      }
                    >
                      {BOOK_CONDITIONS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button
                  type="submit"
                  className="btn-primary"
                  style={{ width: '100%' }}
                  disabled={bookSaving}
                >
                  {bookSaving ? (
                    <>
                      <Loader2 size={14} className="spin" /> Updating Book...
                    </>
                  ) : (
                    'Save Book Metadata'
                  )}
                </button>
              </form>
            )}
          </div>
        )}
      </SlideDrawer>
    </div>
  );
}

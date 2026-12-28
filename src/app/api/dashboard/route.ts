import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { BOOK_CATEGORIES } from '@/lib/db';

export async function GET() {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const today = new Date().toISOString().slice(0, 10);

  const [booksRes, donorsRes, donationsTodayRes, borrowAllRes, exchangesAllRes] = await Promise.all([
    supabase
      .from('books')
      .select('id, title, author, category, book_condition, total_copies, available_copies, date_added')
      .order('id', { ascending: false })
      .range(0, 4999),
    supabase.from('donors').select('*', { count: 'exact', head: true }),
    supabase.from('donations').select('quantity').eq('donation_date', today).range(0, 4999),
    supabase.from('borrow_requests').select('status, due_date').range(0, 4999),
    supabase.from('book_exchanges').select('status').range(0, 4999),
  ]);

  const firstError =
    booksRes.error ||
    donorsRes.error ||
    donationsTodayRes.error ||
    borrowAllRes.error ||
    exchangesAllRes.error;

  if (firstError) {
    return NextResponse.json(
      { error: `Failed to load dashboard metrics: ${firstError.message}` },
      { status: 500 }
    );
  }

  const books = booksRes.data ?? [];
  const catTotals = new Map<string, number>();
  let totalCopies = 0;
  let availableCopies = 0;
  let lowStockCount = 0;

  for (const row of books) {
    const key = String(row.category);
    const total = Number(row.total_copies ?? 0);
    const avail = Number(row.available_copies ?? 0);
    catTotals.set(key, (catTotals.get(key) ?? 0) + avail);
    totalCopies += total;
    availableCopies += avail;
    if (avail <= 1) lowStockCount += 1;
  }

  const categories = BOOK_CATEGORIES.map((name) => ({
    name,
    count: catTotals.get(name) ?? 0,
  }));

  const donatedToday = (donationsTodayRes.data ?? []).reduce(
    (sum, r) => sum + Number(r.quantity ?? 0),
    0
  );

  let pendingBorrows = 0;
  let issuedBorrows = 0;
  let overdueBorrows = 0;
  let returnedBorrows = 0;
  for (const br of borrowAllRes.data ?? []) {
    const st = Number(br.status);
    if (st === 0) pendingBorrows += 1;
    else if (st === 1) {
      if (br.due_date && String(br.due_date).slice(0, 10) < today) {
        overdueBorrows += 1;
      } else {
        issuedBorrows += 1;
      }
    } else if (st === 2) returnedBorrows += 1;
    else if (st === 3) overdueBorrows += 1;
  }

  let proposedExchanges = 0;
  let completedExchanges = 0;
  let cancelledExchanges = 0;
  for (const ex of exchangesAllRes.data ?? []) {
    const st = Number(ex.status);
    if (st === 0) proposedExchanges += 1;
    else if (st === 1) completedExchanges += 1;
    else if (st === 2) cancelledExchanges += 1;
  }

  const recentBooks = books.slice(0, 8).map((b) => ({
    id: Number(b.id),
    title: String(b.title),
    author: String(b.author),
    category: String(b.category),
    book_condition: String(b.book_condition ?? 'Good'),
    total_copies: Number(b.total_copies ?? 0),
    available_copies: Number(b.available_copies ?? 0),
    date_added: b.date_added ? String(b.date_added).slice(0, 10) : '',
  }));

  return NextResponse.json({
    categories,
    kpis: {
      totalDonors: donorsRes.count ?? 0,
      donatedToday,
      activeBorrowings: issuedBorrows + overdueBorrows,
      completedExchanges,
    },
    catalogSummary: {
      totalTitles: books.length,
      totalCopies,
      availableCopies,
      issuedCopies: Math.max(0, totalCopies - availableCopies),
      lowStockCount,
    },
    workflowCounts: {
      pendingBorrows,
      issuedBorrows,
      overdueBorrows,
      returnedBorrows,
      proposedExchanges,
      completedExchanges,
      cancelledExchanges,
    },
    recentBooks,
  });
}

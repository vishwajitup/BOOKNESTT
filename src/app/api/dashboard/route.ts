import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { BOOK_CATEGORIES } from '@/lib/db';

export async function GET() {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const today = new Date().toISOString().slice(0, 10);

  const [booksRes, donorsRes, donationsTodayRes, borrowRes, exchangesRes] = await Promise.all([
    supabase.from('books').select('category, available_copies'),
    supabase.from('donors').select('*', { count: 'exact', head: true }),
    supabase.from('donations').select('quantity').eq('donation_date', today),
    supabase.from('borrow_requests').select('*', { count: 'exact', head: true }).in('status', [1, 3]),
    supabase.from('book_exchanges').select('*', { count: 'exact', head: true }).eq('status', 1),
  ]);

  const catTotals = new Map<string, number>();
  for (const row of booksRes.data ?? []) {
    const key = String(row.category);
    catTotals.set(key, (catTotals.get(key) ?? 0) + Number(row.available_copies ?? 0));
  }

  const categories = BOOK_CATEGORIES.map((name) => ({
    name,
    count: catTotals.get(name) ?? 0,
  }));

  const donatedToday = (donationsTodayRes.data ?? []).reduce(
    (sum, r) => sum + Number(r.quantity ?? 0),
    0
  );

  return NextResponse.json({
    categories,
    kpis: {
      totalDonors: donorsRes.count ?? 0,
      donatedToday,
      activeBorrowings: borrowRes.count ?? 0,
      completedExchanges: exchangesRes.count ?? 0,
    },
  });
}

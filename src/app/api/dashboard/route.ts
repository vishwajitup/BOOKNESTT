import { apiError, apiSuccess, getErrorMessage } from '@/lib/api-response';
import { requireApiAuth } from '@/lib/auth';
import {
  ACTIVE_BORROW_STATUSES,
  BOOK_CATEGORIES,
  EXCHANGE_STATUS,
  type BookCategory,
} from '@/types/database';
import { getTodayIsoDate } from '@/lib/validation';

interface CategoryAggregate {
  category: BookCategory;
  availableCopies: number;
  totalCopies: number;
  bookCount: number;
}

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { adminSupabase } = auth;
  const today = getTodayIsoDate();

  try {
    const [
      booksResult,
      donorsCountResult,
      donationsTodayResult,
      activeBorrowingsResult,
      completedExchangesResult,
    ] = await Promise.all([
      adminSupabase
        .from('books')
        .select('category, available_copies, total_copies'),
      adminSupabase
        .from('donors')
        .select('id', { count: 'exact', head: true }),
      adminSupabase
        .from('donations')
        .select('quantity')
        .eq('donation_date', today),
      adminSupabase
        .from('borrow_records')
        .select('id', { count: 'exact', head: true })
        .in('status', [...ACTIVE_BORROW_STATUSES]),
      adminSupabase
        .from('book_exchanges')
        .select('id', { count: 'exact', head: true })
        .eq('status', EXCHANGE_STATUS.COMPLETED),
    ]);

    if (booksResult.error) {
      return apiError(
        `Failed to load catalog summary: ${booksResult.error.message}`,
        500,
        'DASHBOARD_BOOKS_ERROR'
      );
    }
    if (donorsCountResult.error) {
      return apiError(
        `Failed to load donor count: ${donorsCountResult.error.message}`,
        500,
        'DASHBOARD_DONORS_ERROR'
      );
    }
    if (donationsTodayResult.error) {
      return apiError(
        `Failed to load today's donations: ${donationsTodayResult.error.message}`,
        500,
        'DASHBOARD_DONATIONS_ERROR'
      );
    }
    if (activeBorrowingsResult.error) {
      return apiError(
        `Failed to load active borrowings: ${activeBorrowingsResult.error.message}`,
        500,
        'DASHBOARD_BORROW_ERROR'
      );
    }
    if (completedExchangesResult.error) {
      return apiError(
        `Failed to load completed exchanges: ${completedExchangesResult.error.message}`,
        500,
        'DASHBOARD_EXCHANGE_ERROR'
      );
    }

    const categoryMap = new Map<BookCategory, CategoryAggregate>();
    for (const category of BOOK_CATEGORIES) {
      categoryMap.set(category, {
        category,
        availableCopies: 0,
        totalCopies: 0,
        bookCount: 0,
      });
    }

    let totalAvailableCopies = 0;
    let totalCatalogCopies = 0;

    for (const row of (booksResult.data ?? []) as Array<{
      category: string;
      available_copies: number;
      total_copies: number;
    }>) {
      const available = Number(row.available_copies) || 0;
      const total = Number(row.total_copies) || 0;
      totalAvailableCopies += available;
      totalCatalogCopies += total;

      const entry = categoryMap.get(row.category as BookCategory);
      if (entry) {
        entry.availableCopies += available;
        entry.totalCopies += total;
        entry.bookCount += 1;
      }
    }

    const todayRows = (donationsTodayResult.data ?? []) as Array<{
      quantity: number;
    }>;
    const donatedToday = todayRows.reduce(
      (sum, row) => sum + (Number(row.quantity) || 0),
      0
    );

    const kpis = {
      totalDonors: donorsCountResult.count ?? 0,
      donatedToday,
      donatedTodayRecords: todayRows.length,
      activeBorrowings: activeBorrowingsResult.count ?? 0,
      completedExchanges: completedExchangesResult.count ?? 0,
      totalAvailableCopies,
      totalCatalogCopies,
    };

    const categories = Array.from(categoryMap.values());

    return apiSuccess({
      kpis,
      categories,
      asOf: new Date().toISOString(),
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DASHBOARD_ERROR');
  }
}

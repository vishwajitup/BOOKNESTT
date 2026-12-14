import type { SupabaseClient } from '@supabase/supabase-js';
import { apiError, type ApiErrorBody } from '@/lib/api-response';
import type { NextResponse } from 'next/server';

const MAX_CAS_RETRIES = 4;

export interface BookStockRow {
  id: string;
  title: string;
  total_copies: number;
  available_copies: number;
}

export type StockSyncResult =
  | { ok: true; book: BookStockRow }
  | { ok: false; errorResponse: NextResponse<ApiErrorBody> };

/**
 * Atomically decrements `available_copies` by 1 using compare-and-swap
 * (`available_copies = current AND available_copies > 0`).
 * Returns 404 if the book does not exist, or 409 if no copies are available.
 */
export async function atomicDecrementAvailableCopy(
  supabase: SupabaseClient,
  bookId: string
): Promise<StockSyncResult> {
  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
    const { data: book, error: fetchError } = await supabase
      .from('books')
      .select('id, title, total_copies, available_copies')
      .eq('id', bookId)
      .maybeSingle();

    if (fetchError) {
      return {
        ok: false,
        errorResponse: apiError(
          'Failed to check book stock.',
          500,
          'BOOK_LOOKUP_FAILED'
        ),
      };
    }

    if (!book) {
      return {
        ok: false,
        errorResponse: apiError('Book not found.', 404, 'BOOK_NOT_FOUND'),
      };
    }

    if (book.available_copies <= 0) {
      return {
        ok: false,
        errorResponse: apiError(
          `No available copies left for "${book.title}".`,
          409,
          'OUT_OF_STOCK'
        ),
      };
    }

    const { data: updated, error: updateError } = await supabase
      .from('books')
      .update({ available_copies: book.available_copies - 1 })
      .eq('id', bookId)
      .eq('available_copies', book.available_copies)
      .gt('available_copies', 0)
      .select('id, title, total_copies, available_copies')
      .maybeSingle();

    if (updateError) {
      return {
        ok: false,
        errorResponse: apiError(
          'Failed to decrement available copies.',
          500,
          'STOCK_UPDATE_FAILED'
        ),
      };
    }

    if (updated) {
      return { ok: true, book: updated as BookStockRow };
    }
  }

  return {
    ok: false,
    errorResponse: apiError(
      'Book stock changed concurrently and no available copies remain.',
      409,
      'STOCK_CONFLICT'
    ),
  };
}

/**
 * Atomically restores `available_copies` by 1, strictly capped at `total_copies`.
 */
export async function atomicRestoreAvailableCopy(
  supabase: SupabaseClient,
  bookId: string
): Promise<StockSyncResult> {
  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
    const { data: book, error: fetchError } = await supabase
      .from('books')
      .select('id, title, total_copies, available_copies')
      .eq('id', bookId)
      .maybeSingle();

    if (fetchError) {
      return {
        ok: false,
        errorResponse: apiError(
          'Failed to load book stock.',
          500,
          'BOOK_LOOKUP_FAILED'
        ),
      };
    }

    if (!book) {
      return {
        ok: false,
        errorResponse: apiError('Book not found.', 404, 'BOOK_NOT_FOUND'),
      };
    }

    const nextAvailable = Math.min(book.available_copies + 1, book.total_copies);
    if (nextAvailable === book.available_copies) {
      return { ok: true, book: book as BookStockRow };
    }

    const { data: updated, error: updateError } = await supabase
      .from('books')
      .update({ available_copies: nextAvailable })
      .eq('id', bookId)
      .eq('available_copies', book.available_copies)
      .select('id, title, total_copies, available_copies')
      .maybeSingle();

    if (updateError) {
      return {
        ok: false,
        errorResponse: apiError(
          'Failed to restore available copies.',
          500,
          'STOCK_RESTORE_FAILED'
        ),
      };
    }

    if (updated) {
      return { ok: true, book: updated as BookStockRow };
    }
  }

  return {
    ok: false,
    errorResponse: apiError(
      'Unable to restore book stock due to concurrent updates.',
      409,
      'STOCK_CONFLICT'
    ),
  };
}

/**
 * Atomically adjusts a book's `total_copies` and `available_copies` by `delta`.
 * Rejects decrements that would push `available_copies` or `total_copies` below 0.
 */
export async function atomicAdjustBookCopies(
  supabase: SupabaseClient,
  bookId: string,
  delta: number
): Promise<StockSyncResult> {
  if (delta === 0) {
    const { data: book, error } = await supabase
      .from('books')
      .select('id, title, total_copies, available_copies')
      .eq('id', bookId)
      .maybeSingle();

    if (error || !book) {
      return {
        ok: false,
        errorResponse: apiError('Book not found.', 404, 'BOOK_NOT_FOUND'),
      };
    }
    return { ok: true, book: book as BookStockRow };
  }

  for (let attempt = 0; attempt < MAX_CAS_RETRIES; attempt++) {
    const { data: book, error: fetchError } = await supabase
      .from('books')
      .select('id, title, total_copies, available_copies')
      .eq('id', bookId)
      .maybeSingle();

    if (fetchError) {
      return {
        ok: false,
        errorResponse: apiError(
          'Failed to fetch book stock.',
          500,
          'BOOK_LOOKUP_FAILED'
        ),
      };
    }

    if (!book) {
      return {
        ok: false,
        errorResponse: apiError('Book not found.', 404, 'BOOK_NOT_FOUND'),
      };
    }

    const nextTotal = book.total_copies + delta;
    const nextAvailable = book.available_copies + delta;

    if (nextTotal < 0 || nextAvailable < 0) {
      return {
        ok: false,
        errorResponse: apiError(
          'Cannot reduce stock below currently borrowed copies.',
          409,
          'INSUFFICIENT_AVAILABLE_COPIES'
        ),
      };
    }

    const { data: updated, error: updateError } = await supabase
      .from('books')
      .update({
        total_copies: nextTotal,
        available_copies: nextAvailable,
      })
      .eq('id', bookId)
      .eq('total_copies', book.total_copies)
      .eq('available_copies', book.available_copies)
      .select('id, title, total_copies, available_copies')
      .maybeSingle();

    if (updateError) {
      return {
        ok: false,
        errorResponse: apiError(
          'Failed to update book copy counts.',
          500,
          'STOCK_UPDATE_FAILED'
        ),
      };
    }

    if (updated) {
      return { ok: true, book: updated as BookStockRow };
    }
  }

  return {
    ok: false,
    errorResponse: apiError(
      'Unable to update book copies due to concurrent updates.',
      409,
      'STOCK_CONFLICT'
    ),
  };
}

/**
 * Computes latest `donation_date` per donor ID from `donations`.
 */
export async function fetchLatestDonationDatesMap(
  supabase: SupabaseClient,
  donorIds: string[]
): Promise<Map<string, string>> {
  const latestByDonor = new Map<string, string>();
  if (donorIds.length === 0) return latestByDonor;

  const { data, error } = await supabase
    .from('donations')
    .select('donor_id, donation_date')
    .in('donor_id', donorIds)
    .order('donation_date', { ascending: false });

  if (error || !data) return latestByDonor;

  for (const row of data as Array<{ donor_id: string; donation_date: string }>) {
    const existing = latestByDonor.get(row.donor_id);
    if (!existing || row.donation_date > existing) {
      latestByDonor.set(row.donor_id, row.donation_date);
    }
  }

  return latestByDonor;
}

/**
 * Recomputes and persists `donors.previous_donation` from the `donations` table.
 */
export async function syncDonorPreviousDonation(
  supabase: SupabaseClient,
  donorId: string
): Promise<string | null> {
  const { data } = await supabase
    .from('donations')
    .select('donation_date')
    .eq('donor_id', donorId)
    .order('donation_date', { ascending: false })
    .limit(1)
    .maybeSingle();

  const previousDonation =
    (data as { donation_date?: string } | null)?.donation_date ?? null;

  await supabase
    .from('donors')
    .update({ previous_donation: previousDonation })
    .eq('id', donorId);

  return previousDonation;
}

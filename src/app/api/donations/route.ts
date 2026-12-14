import type { NextRequest } from 'next/server';
import {
  apiError,
  apiSuccess,
  getErrorMessage,
  parseJsonBody,
} from '@/lib/api-response';
import { requireApiAuth } from '@/lib/auth';
import {
  atomicAdjustBookCopies,
  syncDonorPreviousDonation,
} from '@/lib/library-helpers';
import {
  isValidIsoDate,
  isValidUuid,
  parsePagination,
  toIsoDateOnly,
  validateDonationPayload,
} from '@/lib/validation';
import type { Book, Donation } from '@/types/database';

interface DonationJoinRow extends Donation {
  donors?:
    | { name: string; donor_type: string }
    | Array<{ name: string; donor_type: string }>
    | null;
  books?:
    | { title: string; author: string; category: string }
    | Array<{ title: string; author: string; category: string }>
    | null;
}

function formatDonationRow(row: DonationJoinRow) {
  const { donors, books, ...donation } = row;
  const donor = Array.isArray(donors) ? donors[0] : donors;
  const book = Array.isArray(books) ? books[0] : books;

  return {
    ...donation,
    donor_name: donor?.name ?? null,
    donor_type: donor?.donor_type ?? null,
    book_title: book?.title ?? null,
    book_author: book?.author ?? null,
    book_category: book?.category ?? null,
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { adminSupabase } = auth;
  const searchParams = request.nextUrl.searchParams;
  const donorId = searchParams.get('donor_id');
  const bookId = searchParams.get('book_id');
  const dateFrom = searchParams.get('date_from');
  const dateTo = searchParams.get('date_to');
  const { page, limit, from, to } = parsePagination(searchParams);

  if (donorId && !isValidUuid(donorId)) {
    return apiError('Invalid donor_id UUID.', 400, 'INVALID_DONOR_ID');
  }
  if (bookId && !isValidUuid(bookId)) {
    return apiError('Invalid book_id UUID.', 400, 'INVALID_BOOK_ID');
  }
  if (dateFrom && !isValidIsoDate(dateFrom)) {
    return apiError('Invalid date_from ISO date.', 400, 'INVALID_DATE_FROM');
  }
  if (dateTo && !isValidIsoDate(dateTo)) {
    return apiError('Invalid date_to ISO date.', 400, 'INVALID_DATE_TO');
  }

  try {
    let query = adminSupabase
      .from('donations')
      .select(
        '*, donors:donor_id(name, donor_type), books:book_id(title, author, category)',
        { count: 'exact' }
      )
      .order('donation_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (donorId) query = query.eq('donor_id', donorId);
    if (bookId) query = query.eq('book_id', bookId);
    if (dateFrom) query = query.gte('donation_date', toIsoDateOnly(dateFrom));
    if (dateTo) query = query.lte('donation_date', toIsoDateOnly(dateTo));

    const { data, count, error } = await query;

    if (error) {
      return apiError(
        `Failed to fetch donations: ${error.message}`,
        500,
        'DONATIONS_FETCH_ERROR'
      );
    }

    const donations = ((data ?? []) as DonationJoinRow[]).map(
      formatDonationRow
    );

    return apiSuccess({
      donations,
      pagination: {
        page,
        limit,
        total: count ?? donations.length,
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONATIONS_ERROR');
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateDonationPayload(rawBody);
  if (!validation.ok) {
    return apiError(
      validation.error,
      400,
      'VALIDATION_ERROR',
      validation.details
    );
  }

  const { adminSupabase, user } = auth;
  const payload = validation.data;

  try {
    const { data: donor, error: donorError } = await adminSupabase
      .from('donors')
      .select('id, name')
      .eq('id', payload.donor_id)
      .maybeSingle();

    if (donorError) {
      return apiError(
        `Failed to verify donor: ${donorError.message}`,
        500,
        'DONOR_LOOKUP_ERROR'
      );
    }

    if (!donor) {
      return apiError('Donor not found.', 404, 'DONOR_NOT_FOUND');
    }

    let resolvedBook: Book;
    let createdNewBook = false;

    if (payload.book_id) {
      const stockResult = await atomicAdjustBookCopies(
        adminSupabase,
        payload.book_id,
        payload.quantity
      );
      if (!stockResult.ok) return stockResult.errorResponse;

      const { data: fullBook, error: fullBookError } = await adminSupabase
        .from('books')
        .select('*')
        .eq('id', payload.book_id)
        .single();

      if (fullBookError || !fullBook) {
        return apiError(
          'Book stock updated, but failed to retrieve updated book record.',
          500,
          'BOOK_FETCH_ERROR'
        );
      }

      resolvedBook = fullBook as Book;
    } else {
      const nb = payload.new_book!;
      const { data: insertedBook, error: insertBookError } = await adminSupabase
        .from('books')
        .insert({
          title: nb.title,
          author: nb.author,
          category: nb.category,
          isbn: nb.isbn,
          publisher: nb.publisher,
          publication_year: nb.publication_year,
          description: nb.description,
          donor_id: payload.donor_id,
          total_copies: payload.quantity,
          available_copies: payload.quantity,
        })
        .select('*')
        .single();

      if (insertBookError || !insertedBook) {
        return apiError(
          `Failed to create catalog book for donation: ${insertBookError?.message ?? 'Unknown error'}`,
          500,
          'BOOK_CREATE_ERROR'
        );
      }

      resolvedBook = insertedBook as Book;
      createdNewBook = true;
    }

    const { data: donation, error: donationError } = await adminSupabase
      .from('donations')
      .insert({
        donor_id: payload.donor_id,
        book_id: resolvedBook.id,
        quantity: payload.quantity,
        donation_date: payload.donation_date,
        condition_notes: payload.condition_notes,
        logged_by: user.id,
      })
      .select('*')
      .single();

    if (donationError || !donation) {
      if (createdNewBook) {
        await adminSupabase.from('books').delete().eq('id', resolvedBook.id);
      } else {
        await atomicAdjustBookCopies(
          adminSupabase,
          resolvedBook.id,
          -payload.quantity
        );
      }

      return apiError(
        `Failed to record donation: ${donationError?.message ?? 'Unknown error'}`,
        500,
        'DONATION_CREATE_ERROR'
      );
    }

    const previousDonation = await syncDonorPreviousDonation(
      adminSupabase,
      payload.donor_id
    );

    return apiSuccess(
      {
        donation: donation as Donation,
        book: resolvedBook,
        donor_previous_donation: previousDonation,
      },
      201
    );
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONATION_CREATE_ERROR');
  }
}

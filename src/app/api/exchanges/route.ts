import type { NextRequest } from 'next/server';
import {
  apiError,
  apiSuccess,
  getErrorMessage,
  parseJsonBody,
} from '@/lib/api-response';
import { requireApiAuth } from '@/lib/auth';
import {
  isValidUuid,
  parsePagination,
  validateExchangeCreatePayload,
  validateExchangeStatus,
} from '@/lib/validation';
import {
  EXCHANGE_STATUS,
  EXCHANGE_STATUS_LABELS,
  type BookExchange,
  type ExchangeStatus,
} from '@/types/database';

interface ExchangeBookSummary {
  id: string;
  title: string;
  author: string;
  category: string;
  available_copies: number;
}

interface ExchangeJoinRow extends BookExchange {
  offered_book?: ExchangeBookSummary | ExchangeBookSummary[] | null;
  requested_book?: ExchangeBookSummary | ExchangeBookSummary[] | null;
  proposer?:
    | { full_name: string; email: string }
    | Array<{ full_name: string; email: string }>
    | null;
}

function formatExchangeRow(row: ExchangeJoinRow) {
  const { offered_book, requested_book, proposer, ...exchange } = row;
  const offered = Array.isArray(offered_book) ? offered_book[0] : offered_book;
  const requested = Array.isArray(requested_book)
    ? requested_book[0]
    : requested_book;
  const proposerUser = Array.isArray(proposer) ? proposer[0] : proposer;

  return {
    ...exchange,
    status_label: EXCHANGE_STATUS_LABELS[exchange.status],
    offered_book: offered ?? null,
    requested_book: requested ?? null,
    proposer_name: proposerUser?.full_name ?? null,
    proposer_email: proposerUser?.email ?? null,
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { adminSupabase } = auth;
  const searchParams = request.nextUrl.searchParams;
  const statusParam = searchParams.get('status');
  const proposerId = searchParams.get('proposer_id');
  const offeredBookId = searchParams.get('offered_book_id');
  const requestedBookId = searchParams.get('requested_book_id');
  const { page, limit, from, to } = parsePagination(searchParams);

  let statusFilter: ExchangeStatus | null = null;
  if (statusParam !== null && statusParam !== '') {
    const statusRes = validateExchangeStatus(statusParam);
    if (!statusRes.ok) {
      return apiError(statusRes.error, 400, 'INVALID_STATUS', statusRes.details);
    }
    statusFilter = statusRes.data;
  }

  if (proposerId && !isValidUuid(proposerId)) {
    return apiError('Invalid proposer_id UUID.', 400, 'INVALID_PROPOSER_ID');
  }
  if (offeredBookId && !isValidUuid(offeredBookId)) {
    return apiError(
      'Invalid offered_book_id UUID.',
      400,
      'INVALID_OFFERED_BOOK_ID'
    );
  }
  if (requestedBookId && !isValidUuid(requestedBookId)) {
    return apiError(
      'Invalid requested_book_id UUID.',
      400,
      'INVALID_REQUESTED_BOOK_ID'
    );
  }

  try {
    let query = adminSupabase
      .from('book_exchanges')
      .select(
        '*, offered_book:offered_book_id(id, title, author, category, available_copies), requested_book:requested_book_id(id, title, author, category, available_copies), proposer:proposer_id(full_name, email)',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range(from, to);

    if (statusFilter !== null) query = query.eq('status', statusFilter);
    if (proposerId) query = query.eq('proposer_id', proposerId);
    if (offeredBookId) query = query.eq('offered_book_id', offeredBookId);
    if (requestedBookId) query = query.eq('requested_book_id', requestedBookId);

    const { data, count, error } = await query;

    if (error) {
      return apiError(
        `Failed to fetch book exchanges: ${error.message}`,
        500,
        'EXCHANGES_FETCH_ERROR'
      );
    }

    const exchanges = ((data ?? []) as ExchangeJoinRow[]).map(
      formatExchangeRow
    );

    return apiSuccess({
      exchanges,
      pagination: {
        page,
        limit,
        total: count ?? exchanges.length,
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'EXCHANGES_FETCH_ERROR');
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateExchangeCreatePayload(rawBody);
  if (!validation.ok) {
    return apiError(
      validation.error,
      400,
      'VALIDATION_ERROR',
      validation.details
    );
  }

  const { adminSupabase, isStaff, user } = auth;
  const payload = validation.data;

  const effectiveProposerId =
    isStaff && payload.proposer_id ? payload.proposer_id : user.id;
  const effectiveStatus: ExchangeStatus = isStaff
    ? (payload.status ?? EXCHANGE_STATUS.PROPOSED)
    : EXCHANGE_STATUS.PROPOSED;

  try {
    const { data: books, error: booksError } = await adminSupabase
      .from('books')
      .select('id, title, available_copies')
      .in('id', [payload.offered_book_id, payload.requested_book_id]);

    if (booksError) {
      return apiError(
        `Failed to verify exchange books: ${booksError.message}`,
        500,
        'EXCHANGE_BOOKS_LOOKUP_ERROR'
      );
    }

    const bookMap = new Map(
      ((books ?? []) as Array<{ id: string; title: string; available_copies: number }>).map(
        (b) => [b.id, b]
      )
    );

    const offeredBook = bookMap.get(payload.offered_book_id);
    if (!offeredBook) {
      return apiError(
        'Offered book not found in catalog.',
        404,
        'OFFERED_BOOK_NOT_FOUND'
      );
    }

    const requestedBook = bookMap.get(payload.requested_book_id);
    if (!requestedBook) {
      return apiError(
        'Requested book not found in catalog.',
        404,
        'REQUESTED_BOOK_NOT_FOUND'
      );
    }

    if (
      effectiveStatus === EXCHANGE_STATUS.COMPLETED &&
      requestedBook.available_copies <= 0
    ) {
      return apiError(
        `Cannot complete exchange: "${requestedBook.title}" has no available copies.`,
        409,
        'REQUESTED_BOOK_UNAVAILABLE'
      );
    }

    const now = new Date().toISOString();
    const { data: created, error: insertError } = await adminSupabase
      .from('book_exchanges')
      .insert({
        offered_book_id: payload.offered_book_id,
        requested_book_id: payload.requested_book_id,
        proposer_id: effectiveProposerId,
        approved_by:
          effectiveStatus === EXCHANGE_STATUS.COMPLETED ? user.id : null,
        status: effectiveStatus,
        notes: payload.notes,
        proposed_at: now,
        completed_at:
          effectiveStatus === EXCHANGE_STATUS.COMPLETED ? now : null,
      })
      .select('*')
      .single();

    if (insertError || !created) {
      return apiError(
        `Failed to create exchange: ${insertError?.message ?? 'Unknown error'}`,
        500,
        'EXCHANGE_CREATE_ERROR'
      );
    }

    const exchange = created as BookExchange;

    return apiSuccess(
      {
        exchange: {
          ...exchange,
          status_label: EXCHANGE_STATUS_LABELS[exchange.status],
        },
      },
      201
    );
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'EXCHANGE_CREATE_ERROR');
  }
}

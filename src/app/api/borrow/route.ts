import type { NextRequest } from 'next/server';
import {
  apiError,
  apiSuccess,
  getErrorMessage,
  parseJsonBody,
} from '@/lib/api-response';
import { requireApiAuth } from '@/lib/auth';
import {
  atomicDecrementAvailableCopy,
  atomicRestoreAvailableCopy,
} from '@/lib/library-helpers';
import {
  isValidUuid,
  parsePagination,
  USER_ROLE_LEVELS,
  validateBorrowCreatePayload,
  validateBorrowStatus,
} from '@/lib/validation';
import {
  ACTIVE_BORROW_STATUSES,
  BORROW_STATUS,
  BORROW_STATUS_LABELS,
  type BorrowRecord,
  type BorrowStatus,
} from '@/types/database';

interface BorrowJoinRow extends BorrowRecord {
  books?:
    | { title: string; author: string; category: string; available_copies: number }
    | Array<{ title: string; author: string; category: string; available_copies: number }>
    | null;
  borrower?:
    | { full_name: string; email: string }
    | Array<{ full_name: string; email: string }>
    | null;
}

function formatBorrowRow(row: BorrowJoinRow) {
  const { books, borrower, ...record } = row;
  const book = Array.isArray(books) ? books[0] : books;
  const user = Array.isArray(borrower) ? borrower[0] : borrower;

  return {
    ...record,
    status_label: BORROW_STATUS_LABELS[record.status],
    book_title: book?.title ?? null,
    book_author: book?.author ?? null,
    book_category: book?.category ?? null,
    book_available_copies: book?.available_copies ?? null,
    borrower_name: user?.full_name ?? null,
    borrower_email: user?.email ?? null,
  };
}

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.MEMBER);
  if (auth.errorResponse) return auth.errorResponse;

  const { adminSupabase, isStaff, user } = auth;
  const searchParams = request.nextUrl.searchParams;
  const statusParam = searchParams.get('status');
  const userIdParam = searchParams.get('user_id');
  const bookIdParam = searchParams.get('book_id');
  const { page, limit, from, to } = parsePagination(searchParams);

  let statusFilter: BorrowStatus | null = null;
  if (statusParam !== null && statusParam !== '') {
    const statusRes = validateBorrowStatus(statusParam);
    if (!statusRes.ok) {
      return apiError(statusRes.error, 400, 'INVALID_STATUS', statusRes.details);
    }
    statusFilter = statusRes.data;
  }

  if (userIdParam && !isValidUuid(userIdParam)) {
    return apiError('Invalid user_id UUID.', 400, 'INVALID_USER_ID');
  }
  if (bookIdParam && !isValidUuid(bookIdParam)) {
    return apiError('Invalid book_id UUID.', 400, 'INVALID_BOOK_ID');
  }

  try {
    let query = adminSupabase
      .from('borrow_records')
      .select(
        '*, books:book_id(title, author, category, available_copies), borrower:user_id(full_name, email)',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range(from, to);

    if (!isStaff) {
      query = query.eq('user_id', user.id);
    } else if (userIdParam) {
      query = query.eq('user_id', userIdParam);
    }

    if (bookIdParam) {
      query = query.eq('book_id', bookIdParam);
    }
    if (statusFilter !== null) {
      query = query.eq('status', statusFilter);
    }

    const { data, count, error } = await query;

    if (error) {
      return apiError(
        `Failed to fetch borrow records: ${error.message}`,
        500,
        'BORROW_FETCH_ERROR'
      );
    }

    const records = ((data ?? []) as BorrowJoinRow[]).map(formatBorrowRow);

    return apiSuccess({
      borrowings: records,
      pagination: {
        page,
        limit,
        total: count ?? records.length,
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'BORROW_FETCH_ERROR');
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.MEMBER);
  if (auth.errorResponse) return auth.errorResponse;

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateBorrowCreatePayload(rawBody);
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

  // Non-staff members are always forced to Pending (0) for themselves.
  const effectiveUserId = isStaff && payload.user_id ? payload.user_id : user.id;
  const effectiveStatus: BorrowStatus = isStaff
    ? (payload.status ?? BORROW_STATUS.PENDING)
    : BORROW_STATUS.PENDING;

  try {
    if (isStaff && effectiveUserId !== user.id) {
      const { data: targetUser, error: userLookupError } = await adminSupabase
        .from('users')
        .select('id, is_active')
        .eq('id', effectiveUserId)
        .maybeSingle();

      if (userLookupError) {
        return apiError(
          `Failed to verify borrower account: ${userLookupError.message}`,
          500,
          'USER_LOOKUP_ERROR'
        );
      }

      if (!targetUser) {
        return apiError('Borrower user not found.', 404, 'USER_NOT_FOUND');
      }
      if (!targetUser.is_active) {
        return apiError(
          'Cannot issue a book to an inactive user account.',
          409,
          'BORROWER_INACTIVE'
        );
      }
    }

    const isActiveStatus = ACTIVE_BORROW_STATUSES.includes(effectiveStatus);
    let decrementedStock = false;

    if (isActiveStatus) {
      const stockResult = await atomicDecrementAvailableCopy(
        adminSupabase,
        payload.book_id
      );
      if (!stockResult.ok) return stockResult.errorResponse;
      decrementedStock = true;
    } else {
      const { data: book, error: bookError } = await adminSupabase
        .from('books')
        .select('id')
        .eq('id', payload.book_id)
        .maybeSingle();

      if (bookError) {
        return apiError(
          `Failed to verify book: ${bookError.message}`,
          500,
          'BOOK_LOOKUP_ERROR'
        );
      }
      if (!book) {
        return apiError('Book not found.', 404, 'BOOK_NOT_FOUND');
      }
    }

    const { data: created, error: insertError } = await adminSupabase
      .from('borrow_records')
      .insert({
        book_id: payload.book_id,
        user_id: effectiveUserId,
        status: effectiveStatus,
        issue_date: payload.issue_date,
        due_date: payload.due_date,
        return_date: null,
        notes: payload.notes,
        processed_by: isStaff ? user.id : null,
      })
      .select('*')
      .single();

    if (insertError || !created) {
      if (decrementedStock) {
        await atomicRestoreAvailableCopy(adminSupabase, payload.book_id);
      }
      return apiError(
        `Failed to create borrow record: ${insertError?.message ?? 'Unknown error'}`,
        500,
        'BORROW_CREATE_ERROR'
      );
    }

    const record = created as BorrowRecord;

    return apiSuccess(
      {
        borrowing: {
          ...record,
          status_label: BORROW_STATUS_LABELS[record.status],
        },
      },
      201
    );
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'BORROW_CREATE_ERROR');
  }
}

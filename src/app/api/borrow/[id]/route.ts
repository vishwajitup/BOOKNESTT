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
  getTodayIsoDate,
  isValidUuid,
  USER_ROLE_LEVELS,
  validateBorrowDateOrder,
  validateBorrowUpdatePayload,
} from '@/lib/validation';
import {
  ACTIVE_BORROW_STATUSES,
  BORROW_STATUS,
  BORROW_STATUS_LABELS,
  type BorrowRecord,
} from '@/types/database';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.MEMBER);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid borrow record ID.', 400, 'INVALID_ID');
  }

  const { adminSupabase, isStaff, user } = auth;

  try {
    const { data, error } = await adminSupabase
      .from('borrow_records')
      .select(
        '*, books:book_id(title, author, category, total_copies, available_copies), borrower:user_id(full_name, email)'
      )
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return apiError(
        `Failed to load borrow record: ${error.message}`,
        500,
        'BORROW_FETCH_ERROR'
      );
    }

    if (!data) {
      return apiError('Borrow record not found.', 404, 'BORROW_NOT_FOUND');
    }

    if (!isStaff && (data as BorrowRecord).user_id !== user.id) {
      return apiError(
        'You do not have permission to view this borrow record.',
        403,
        'FORBIDDEN'
      );
    }

    return apiSuccess({
      borrowing: {
        ...data,
        status_label: BORROW_STATUS_LABELS[(data as BorrowRecord).status],
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'BORROW_FETCH_ERROR');
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.COORDINATOR);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid borrow record ID.', 400, 'INVALID_ID');
  }

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateBorrowUpdatePayload(rawBody);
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
    const { data: existingRow, error: lookupError } = await adminSupabase
      .from('borrow_records')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to load borrow record: ${lookupError.message}`,
        500,
        'BORROW_LOOKUP_ERROR'
      );
    }

    if (!existingRow) {
      return apiError('Borrow record not found.', 404, 'BORROW_NOT_FOUND');
    }

    const existing = existingRow as BorrowRecord;
    const effectiveIssueDate = payload.issue_date ?? existing.issue_date;
    const effectiveDueDate = payload.due_date ?? existing.due_date;

    const dateOrder = validateBorrowDateOrder(
      effectiveIssueDate,
      effectiveDueDate
    );
    if (!dateOrder.ok) {
      return apiError(
        dateOrder.error,
        400,
        'VALIDATION_ERROR',
        dateOrder.details
      );
    }

    const nextStatus = payload.status ?? existing.status;
    const wasActive = ACTIVE_BORROW_STATUSES.includes(existing.status);
    const willBeActive = ACTIVE_BORROW_STATUSES.includes(nextStatus);

    let stockOperation: 'decremented' | 'restored' | null = null;

    if (!wasActive && willBeActive) {
      const decResult = await atomicDecrementAvailableCopy(
        adminSupabase,
        existing.book_id
      );
      if (!decResult.ok) return decResult.errorResponse;
      stockOperation = 'decremented';
    } else if (wasActive && !willBeActive) {
      const restoreResult = await atomicRestoreAvailableCopy(
        adminSupabase,
        existing.book_id
      );
      if (!restoreResult.ok) return restoreResult.errorResponse;
      stockOperation = 'restored';
    }

    const updateFields: Record<string, unknown> = {
      ...payload,
      issue_date: dateOrder.data.issue_date,
      due_date: dateOrder.data.due_date,
      processed_by: user.id,
    };

    if (
      nextStatus === BORROW_STATUS.RETURNED &&
      payload.return_date === undefined &&
      !existing.return_date
    ) {
      updateFields.return_date = getTodayIsoDate();
    }

    const { data: updatedRow, error: updateError } = await adminSupabase
      .from('borrow_records')
      .update(updateFields)
      .eq('id', id)
      .select('*')
      .single();

    if (updateError || !updatedRow) {
      if (stockOperation === 'decremented') {
        await atomicRestoreAvailableCopy(adminSupabase, existing.book_id);
      } else if (stockOperation === 'restored') {
        await atomicDecrementAvailableCopy(adminSupabase, existing.book_id);
      }

      return apiError(
        `Failed to update borrow record: ${updateError?.message ?? 'Unknown error'}`,
        500,
        'BORROW_UPDATE_ERROR'
      );
    }

    const updated = updatedRow as BorrowRecord;

    return apiSuccess({
      borrowing: {
        ...updated,
        status_label: BORROW_STATUS_LABELS[updated.status],
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'BORROW_UPDATE_ERROR');
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.COORDINATOR);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid borrow record ID.', 400, 'INVALID_ID');
  }

  const { adminSupabase } = auth;

  try {
    const { data: existingRow, error: lookupError } = await adminSupabase
      .from('borrow_records')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to load borrow record: ${lookupError.message}`,
        500,
        'BORROW_LOOKUP_ERROR'
      );
    }

    if (!existingRow) {
      return apiError('Borrow record not found.', 404, 'BORROW_NOT_FOUND');
    }

    const existing = existingRow as BorrowRecord;
    const wasActive = ACTIVE_BORROW_STATUSES.includes(existing.status);

    if (wasActive) {
      const restoreResult = await atomicRestoreAvailableCopy(
        adminSupabase,
        existing.book_id
      );
      if (!restoreResult.ok) return restoreResult.errorResponse;
    }

    const { error: deleteError } = await adminSupabase
      .from('borrow_records')
      .delete()
      .eq('id', id);

    if (deleteError) {
      if (wasActive) {
        await atomicDecrementAvailableCopy(adminSupabase, existing.book_id);
      }
      return apiError(
        `Failed to delete borrow record: ${deleteError.message}`,
        500,
        'BORROW_DELETE_ERROR'
      );
    }

    return apiSuccess({ deleted: true, id });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'BORROW_DELETE_ERROR');
  }
}

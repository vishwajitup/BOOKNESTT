import type { NextRequest } from 'next/server';
import {
  apiError,
  apiSuccess,
  getErrorMessage,
  parseJsonBody,
} from '@/lib/api-response';
import { requireApiAuth } from '@/lib/auth';
import { isValidUuid, validateExchangeUpdatePayload } from '@/lib/validation';
import {
  EXCHANGE_STATUS,
  EXCHANGE_STATUS_LABELS,
  type BookExchange,
} from '@/types/database';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid exchange ID.', 400, 'INVALID_ID');
  }

  const { adminSupabase } = auth;

  try {
    const { data, error } = await adminSupabase
      .from('book_exchanges')
      .select(
        '*, offered_book:offered_book_id(id, title, author, category, available_copies), requested_book:requested_book_id(id, title, author, category, available_copies), proposer:proposer_id(full_name, email)'
      )
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return apiError(
        `Failed to fetch exchange: ${error.message}`,
        500,
        'EXCHANGE_FETCH_ERROR'
      );
    }

    if (!data) {
      return apiError('Book exchange not found.', 404, 'EXCHANGE_NOT_FOUND');
    }

    return apiSuccess({
      exchange: {
        ...data,
        status_label: EXCHANGE_STATUS_LABELS[(data as BookExchange).status],
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'EXCHANGE_FETCH_ERROR');
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid exchange ID.', 400, 'INVALID_ID');
  }

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateExchangeUpdatePayload(rawBody);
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

  try {
    const { data: existingRow, error: lookupError } = await adminSupabase
      .from('book_exchanges')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to look up exchange: ${lookupError.message}`,
        500,
        'EXCHANGE_LOOKUP_ERROR'
      );
    }

    if (!existingRow) {
      return apiError('Book exchange not found.', 404, 'EXCHANGE_NOT_FOUND');
    }

    const existing = existingRow as BookExchange;

    if (!isStaff && existing.proposer_id !== user.id) {
      return apiError(
        'You do not have permission to update this exchange.',
        403,
        'FORBIDDEN'
      );
    }

    if (payload.status !== undefined && payload.status !== existing.status) {
      if (existing.status !== EXCHANGE_STATUS.PROPOSED) {
        return apiError(
          `Cannot change exchange status once it is ${EXCHANGE_STATUS_LABELS[existing.status]}.`,
          409,
          'EXCHANGE_FINALIZED'
        );
      }

      if (payload.status === EXCHANGE_STATUS.COMPLETED && !isStaff) {
        return apiError(
          'Only Coordinators or Admins can mark an exchange as Completed.',
          403,
          'FORBIDDEN'
        );
      }

      if (payload.status === EXCHANGE_STATUS.COMPLETED) {
        const { data: requestedBook, error: bookError } = await adminSupabase
          .from('books')
          .select('id, title, available_copies')
          .eq('id', existing.requested_book_id)
          .maybeSingle();

        if (bookError || !requestedBook) {
          return apiError(
            'Requested book no longer exists in catalog.',
            404,
            'REQUESTED_BOOK_NOT_FOUND'
          );
        }

        if (requestedBook.available_copies <= 0) {
          return apiError(
            `Cannot complete exchange: "${requestedBook.title}" has no available copies.`,
            409,
            'REQUESTED_BOOK_UNAVAILABLE'
          );
        }
      }
    }

    const updateFields: Record<string, unknown> = { ...payload };
    if (
      payload.status === EXCHANGE_STATUS.COMPLETED &&
      existing.status !== EXCHANGE_STATUS.COMPLETED
    ) {
      updateFields.completed_at = new Date().toISOString();
      updateFields.approved_by = user.id;
    }

    const { data: updatedRow, error: updateError } = await adminSupabase
      .from('book_exchanges')
      .update(updateFields)
      .eq('id', id)
      .select('*')
      .single();

    if (updateError || !updatedRow) {
      return apiError(
        `Failed to update exchange: ${updateError?.message ?? 'Unknown error'}`,
        500,
        'EXCHANGE_UPDATE_ERROR'
      );
    }

    const updated = updatedRow as BookExchange;

    return apiSuccess({
      exchange: {
        ...updated,
        status_label: EXCHANGE_STATUS_LABELS[updated.status],
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'EXCHANGE_UPDATE_ERROR');
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid exchange ID.', 400, 'INVALID_ID');
  }

  const { adminSupabase, isStaff, user } = auth;

  try {
    const { data: existingRow, error: lookupError } = await adminSupabase
      .from('book_exchanges')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to look up exchange: ${lookupError.message}`,
        500,
        'EXCHANGE_LOOKUP_ERROR'
      );
    }

    if (!existingRow) {
      return apiError('Book exchange not found.', 404, 'EXCHANGE_NOT_FOUND');
    }

    const existing = existingRow as BookExchange;

    if (!isStaff && existing.proposer_id !== user.id) {
      return apiError(
        'You do not have permission to delete this exchange.',
        403,
        'FORBIDDEN'
      );
    }

    if (!isStaff && existing.status === EXCHANGE_STATUS.COMPLETED) {
      return apiError(
        'Completed exchanges can only be deleted by Coordinators or Admins.',
        403,
        'FORBIDDEN'
      );
    }

    const { error: deleteError } = await adminSupabase
      .from('book_exchanges')
      .delete()
      .eq('id', id);

    if (deleteError) {
      return apiError(
        `Failed to delete exchange: ${deleteError.message}`,
        500,
        'EXCHANGE_DELETE_ERROR'
      );
    }

    return apiSuccess({ deleted: true, id });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'EXCHANGE_DELETE_ERROR');
  }
}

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
  isValidUuid,
  USER_ROLE_LEVELS,
  validateDonationUpdatePayload,
} from '@/lib/validation';
import type { Donation } from '@/types/database';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid donation ID.', 400, 'INVALID_ID');
  }

  const { adminSupabase } = auth;

  try {
    const { data, error } = await adminSupabase
      .from('donations')
      .select(
        '*, donors:donor_id(name, donor_type), books:book_id(title, author, category, total_copies, available_copies)'
      )
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return apiError(
        `Failed to fetch donation: ${error.message}`,
        500,
        'DONATION_FETCH_ERROR'
      );
    }

    if (!data) {
      return apiError('Donation not found.', 404, 'DONATION_NOT_FOUND');
    }

    return apiSuccess({ donation: data });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONATION_FETCH_ERROR');
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.COORDINATOR);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid donation ID.', 400, 'INVALID_ID');
  }

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateDonationUpdatePayload(rawBody);
  if (!validation.ok) {
    return apiError(
      validation.error,
      400,
      'VALIDATION_ERROR',
      validation.details
    );
  }

  const { adminSupabase } = auth;

  try {
    const { data: existing, error: lookupError } = await adminSupabase
      .from('donations')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to look up donation: ${lookupError.message}`,
        500,
        'DONATION_LOOKUP_ERROR'
      );
    }

    if (!existing) {
      return apiError('Donation not found.', 404, 'DONATION_NOT_FOUND');
    }

    const existingDonation = existing as Donation;
    const quantityDelta =
      validation.data.quantity !== undefined
        ? validation.data.quantity - existingDonation.quantity
        : 0;

    if (quantityDelta !== 0) {
      const stockResult = await atomicAdjustBookCopies(
        adminSupabase,
        existingDonation.book_id,
        quantityDelta
      );
      if (!stockResult.ok) return stockResult.errorResponse;
    }

    const { data: updated, error: updateError } = await adminSupabase
      .from('donations')
      .update(validation.data)
      .eq('id', id)
      .select('*')
      .single();

    if (updateError) {
      if (quantityDelta !== 0) {
        await atomicAdjustBookCopies(
          adminSupabase,
          existingDonation.book_id,
          -quantityDelta
        );
      }
      return apiError(
        `Failed to update donation: ${updateError.message}`,
        500,
        'DONATION_UPDATE_ERROR'
      );
    }

    await syncDonorPreviousDonation(adminSupabase, existingDonation.donor_id);

    return apiSuccess({ donation: updated as Donation });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONATION_UPDATE_ERROR');
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.COORDINATOR);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid donation ID.', 400, 'INVALID_ID');
  }

  const { adminSupabase } = auth;

  try {
    const { data: existing, error: lookupError } = await adminSupabase
      .from('donations')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to look up donation: ${lookupError.message}`,
        500,
        'DONATION_LOOKUP_ERROR'
      );
    }

    if (!existing) {
      return apiError('Donation not found.', 404, 'DONATION_NOT_FOUND');
    }

    const existingDonation = existing as Donation;

    const stockResult = await atomicAdjustBookCopies(
      adminSupabase,
      existingDonation.book_id,
      -existingDonation.quantity
    );
    if (!stockResult.ok) return stockResult.errorResponse;

    const { error: deleteError } = await adminSupabase
      .from('donations')
      .delete()
      .eq('id', id);

    if (deleteError) {
      await atomicAdjustBookCopies(
        adminSupabase,
        existingDonation.book_id,
        existingDonation.quantity
      );
      return apiError(
        `Failed to delete donation: ${deleteError.message}`,
        500,
        'DONATION_DELETE_ERROR'
      );
    }

    await syncDonorPreviousDonation(adminSupabase, existingDonation.donor_id);

    return apiSuccess({ deleted: true, id });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONATION_DELETE_ERROR');
  }
}

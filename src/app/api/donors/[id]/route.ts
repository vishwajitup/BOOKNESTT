import type { NextRequest } from 'next/server';
import {
  apiError,
  apiSuccess,
  getErrorMessage,
  parseJsonBody,
} from '@/lib/api-response';
import { requireApiAuth } from '@/lib/auth';
import { fetchLatestDonationDatesMap } from '@/lib/library-helpers';
import {
  isValidUuid,
  USER_ROLE_LEVELS,
  validateDonorPayload,
} from '@/lib/validation';
import type { Donor } from '@/types/database';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid donor ID.', 400, 'INVALID_ID');
  }

  const { adminSupabase } = auth;

  try {
    const { data, error } = await adminSupabase
      .from('donors')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return apiError(
        `Failed to load donor: ${error.message}`,
        500,
        'DONOR_FETCH_ERROR'
      );
    }

    if (!data) {
      return apiError('Donor not found.', 404, 'DONOR_NOT_FOUND');
    }

    const latestMap = await fetchLatestDonationDatesMap(adminSupabase, [id]);
    const donor = data as Donor;

    return apiSuccess({
      donor: {
        ...donor,
        previous_donation:
          latestMap.get(id) ?? donor.previous_donation ?? null,
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONOR_FETCH_ERROR');
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.COORDINATOR);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid donor ID.', 400, 'INVALID_ID');
  }

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateDonorPayload(rawBody, { partial: true });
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
      .from('donors')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to look up donor: ${lookupError.message}`,
        500,
        'DONOR_LOOKUP_ERROR'
      );
    }

    if (!existing) {
      return apiError('Donor not found.', 404, 'DONOR_NOT_FOUND');
    }

    if (validation.data.email && validation.data.email !== existing.email) {
      const { data: emailConflict } = await adminSupabase
        .from('donors')
        .select('id')
        .eq('email', validation.data.email)
        .neq('id', id)
        .maybeSingle();

      if (emailConflict) {
        return apiError(
          'Another donor is already registered with this email.',
          409,
          'DUPLICATE_DONOR_EMAIL'
        );
      }
    }

    const latestMap = await fetchLatestDonationDatesMap(adminSupabase, [id]);
    const computedPreviousDonation =
      latestMap.get(id) ?? (existing as Donor).previous_donation ?? null;

    const { data: updated, error: updateError } = await adminSupabase
      .from('donors')
      .update({
        ...validation.data,
        previous_donation: computedPreviousDonation,
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updateError) {
      return apiError(
        `Failed to update donor: ${updateError.message}`,
        500,
        'DONOR_UPDATE_ERROR'
      );
    }

    return apiSuccess({ donor: updated as Donor });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONOR_UPDATE_ERROR');
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.COORDINATOR);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid donor ID.', 400, 'INVALID_ID');
  }

  const { adminSupabase } = auth;

  try {
    const { data: existing, error: lookupError } = await adminSupabase
      .from('donors')
      .select('id')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to look up donor: ${lookupError.message}`,
        500,
        'DONOR_LOOKUP_ERROR'
      );
    }

    if (!existing) {
      return apiError('Donor not found.', 404, 'DONOR_NOT_FOUND');
    }

    const [{ count: donationCount }, { count: bookCount }] = await Promise.all([
      adminSupabase
        .from('donations')
        .select('id', { count: 'exact', head: true })
        .eq('donor_id', id),
      adminSupabase
        .from('books')
        .select('id', { count: 'exact', head: true })
        .eq('donor_id', id),
    ]);

    if ((donationCount ?? 0) > 0 || (bookCount ?? 0) > 0) {
      return apiError(
        'Cannot delete donor with existing donations or catalog books.',
        409,
        'DONOR_IN_USE'
      );
    }

    const { error: deleteError } = await adminSupabase
      .from('donors')
      .delete()
      .eq('id', id);

    if (deleteError) {
      return apiError(
        `Failed to delete donor: ${deleteError.message}`,
        500,
        'DONOR_DELETE_ERROR'
      );
    }

    return apiSuccess({ deleted: true, id });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONOR_DELETE_ERROR');
  }
}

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
  DONOR_TYPES,
  isValidDonorType,
  parsePagination,
  USER_ROLE_LEVELS,
  validateDonorPayload,
} from '@/lib/validation';
import type { Donor } from '@/types/database';

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth();
  if (auth.errorResponse) return auth.errorResponse;

  const { adminSupabase } = auth;
  const searchParams = request.nextUrl.searchParams;
  const donorType = searchParams.get('donor_type');
  const search = searchParams.get('search')?.trim();
  const { page, limit, from, to } = parsePagination(searchParams);

  if (donorType && !isValidDonorType(donorType)) {
    return apiError(
      `Invalid donor_type filter. Expected one of: ${DONOR_TYPES.join(', ')}.`,
      400,
      'INVALID_DONOR_TYPE'
    );
  }

  try {
    let query = adminSupabase
      .from('donors')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (donorType) {
      query = query.eq('donor_type', donorType);
    }

    if (search) {
      const escaped = search.replace(/[%_,()]/g, ' ').trim();
      if (escaped) {
        query = query.or(
          `name.ilike.%${escaped}%,email.ilike.%${escaped}%,phone.ilike.%${escaped}%`
        );
      }
    }

    const { data, count, error } = await query;

    if (error) {
      return apiError(
        `Failed to fetch donors: ${error.message}`,
        500,
        'DONORS_FETCH_ERROR'
      );
    }

    const donors = (data ?? []) as Donor[];
    const latestDonationMap = await fetchLatestDonationDatesMap(
      adminSupabase,
      donors.map((d) => d.id)
    );

    const enrichedDonors = donors.map((donor) => ({
      ...donor,
      previous_donation:
        latestDonationMap.get(donor.id) ?? donor.previous_donation ?? null,
    }));

    return apiSuccess({
      donors: enrichedDonors,
      pagination: {
        page,
        limit,
        total: count ?? enrichedDonors.length,
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONORS_ERROR');
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.COORDINATOR);
  if (auth.errorResponse) return auth.errorResponse;

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateDonorPayload(rawBody, { partial: false });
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
    const { data: existingDonor } = await adminSupabase
      .from('donors')
      .select('id')
      .eq('email', validation.data.email!)
      .maybeSingle();

    if (existingDonor) {
      return apiError(
        'A donor with this email address already exists.',
        409,
        'DUPLICATE_DONOR_EMAIL'
      );
    }

    const { data, error } = await adminSupabase
      .from('donors')
      .insert({
        name: validation.data.name,
        donor_type: validation.data.donor_type,
        email: validation.data.email,
        phone: validation.data.phone,
        address: validation.data.address ?? null,
        notes: validation.data.notes ?? null,
        previous_donation: null,
      })
      .select('*')
      .single();

    if (error) {
      return apiError(
        `Failed to create donor: ${error.message}`,
        500,
        'DONOR_CREATE_ERROR'
      );
    }

    return apiSuccess({ donor: data as Donor }, 201);
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'DONOR_CREATE_ERROR');
  }
}

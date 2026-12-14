import type { NextRequest } from 'next/server';
import {
  apiError,
  apiSuccess,
  getErrorMessage,
  parseJsonBody,
} from '@/lib/api-response';
import { requireApiAuth } from '@/lib/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  isValidUuid,
  USER_ROLE_LABELS,
  USER_ROLE_LEVELS,
  validateUserUpdatePayload,
} from '@/lib/validation';
import { ACTIVE_BORROW_STATUSES, type UserProfile } from '@/types/database';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.ADMIN);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid user ID.', 400, 'INVALID_ID');
  }

  const adminSupabase = createAdminClient();

  try {
    const { data, error } = await adminSupabase
      .from('users')
      .select(
        'id, email, full_name, role_level, role_name, phone, is_active, created_at, updated_at'
      )
      .eq('id', id)
      .maybeSingle();

    if (error) {
      return apiError(
        `Failed to fetch user: ${error.message}`,
        500,
        'USER_FETCH_ERROR'
      );
    }

    if (!data) {
      return apiError('User not found.', 404, 'USER_NOT_FOUND');
    }

    return apiSuccess({ user: data as UserProfile });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'USER_FETCH_ERROR');
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.ADMIN);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid user ID.', 400, 'INVALID_ID');
  }

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateUserUpdatePayload(rawBody);
  if (!validation.ok) {
    return apiError(
      validation.error,
      400,
      'VALIDATION_ERROR',
      validation.details
    );
  }

  const payload = validation.data;

  if (id === auth.user.id) {
    if (
      payload.role_level !== undefined &&
      payload.role_level > USER_ROLE_LEVELS.ADMIN
    ) {
      return apiError(
        'Administrators cannot demote their own role.',
        409,
        'SELF_DEMOTION_FORBIDDEN'
      );
    }
    if (payload.is_active === false) {
      return apiError(
        'Administrators cannot deactivate their own account.',
        409,
        'SELF_DEACTIVATION_FORBIDDEN'
      );
    }
  }

  const adminSupabase = createAdminClient();

  try {
    const { data: existing, error: lookupError } = await adminSupabase
      .from('users')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to look up user: ${lookupError.message}`,
        500,
        'USER_LOOKUP_ERROR'
      );
    }

    if (!existing) {
      return apiError('User not found.', 404, 'USER_NOT_FOUND');
    }

    const updateFields: Record<string, unknown> = { ...payload };
    if (payload.role_level !== undefined) {
      updateFields.role_name = USER_ROLE_LABELS[payload.role_level];
    }

    const { data: updated, error: updateError } = await adminSupabase
      .from('users')
      .update(updateFields)
      .eq('id', id)
      .select(
        'id, email, full_name, role_level, role_name, phone, is_active, created_at, updated_at'
      )
      .single();

    if (updateError || !updated) {
      return apiError(
        `Failed to update user: ${updateError?.message ?? 'Unknown error'}`,
        500,
        'USER_UPDATE_ERROR'
      );
    }

    const updatedProfile = updated as UserProfile;

    await adminSupabase.auth.admin.updateUserById(id, {
      user_metadata: {
        full_name: updatedProfile.full_name,
        role_level: updatedProfile.role_level,
        role_name: updatedProfile.role_name,
      },
    });

    return apiSuccess({ user: updatedProfile });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'USER_UPDATE_ERROR');
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.ADMIN);
  if (auth.errorResponse) return auth.errorResponse;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return apiError('Invalid user ID.', 400, 'INVALID_ID');
  }

  if (id === auth.user.id) {
    return apiError(
      'Administrators cannot delete their own account.',
      409,
      'SELF_DELETE_FORBIDDEN'
    );
  }

  const adminSupabase = createAdminClient();

  try {
    const { data: existing, error: lookupError } = await adminSupabase
      .from('users')
      .select('id')
      .eq('id', id)
      .maybeSingle();

    if (lookupError) {
      return apiError(
        `Failed to look up user: ${lookupError.message}`,
        500,
        'USER_LOOKUP_ERROR'
      );
    }

    if (!existing) {
      return apiError('User not found.', 404, 'USER_NOT_FOUND');
    }

    const { count: activeBorrowCount } = await adminSupabase
      .from('borrow_records')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', id)
      .in('status', [...ACTIVE_BORROW_STATUSES]);

    if ((activeBorrowCount ?? 0) > 0) {
      return apiError(
        'Cannot delete user with active issued or overdue borrowings.',
        409,
        'USER_HAS_ACTIVE_BORROWINGS'
      );
    }

    const { error: deleteProfileError } = await adminSupabase
      .from('users')
      .delete()
      .eq('id', id);

    if (deleteProfileError) {
      return apiError(
        `Failed to delete user profile: ${deleteProfileError.message}`,
        500,
        'USER_DELETE_ERROR'
      );
    }

    const { error: deleteAuthError } =
      await adminSupabase.auth.admin.deleteUser(id);

    if (deleteAuthError) {
      return apiError(
        `User profile deleted, but failed to remove auth account: ${deleteAuthError.message}`,
        500,
        'AUTH_DELETE_ERROR'
      );
    }

    return apiSuccess({ deleted: true, id });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'USER_DELETE_ERROR');
  }
}

import { headers } from 'next/headers';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import type { NextResponse } from 'next/server';
import { apiError, type ApiErrorBody } from '@/lib/api-response';
import { createAdminClient, createStatelessClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import {
  USER_ROLE_LABELS,
  USER_ROLE_LEVELS,
  type UserProfile,
  type UserRoleLevel,
} from '@/types/database';

export interface AuthSuccess {
  user: User;
  profile: UserProfile;
  supabase: SupabaseClient;
  adminSupabase: SupabaseClient;
  isStaff: boolean;
  errorResponse: null;
}

export interface AuthFailure {
  user: null;
  profile: null;
  supabase: null;
  adminSupabase: null;
  isStaff: false;
  errorResponse: NextResponse<ApiErrorBody>;
}

export type RequireApiAuthResult = AuthSuccess | AuthFailure;

function failAuth(
  message: string,
  status: 401 | 403,
  code: string
): AuthFailure {
  return {
    user: null,
    profile: null,
    supabase: null,
    adminSupabase: null,
    isStaff: false,
    errorResponse: apiError(message, status, code),
  };
}

/**
 * Authenticates the current API caller using either the SSR cookie session
 * or an `Authorization: Bearer <jwt>` header, then verifies active status and
 * role hierarchy (`profile.role_level <= maxRoleLevel`).
 *
 * Role levels:
 * - `1`: Admin
 * - `2`: Coordinator (or Admin)
 * - `3`: Librarian
 * - `4`: Volunteer
 * - `5`: Member (default — any active authenticated user)
 */
export async function requireApiAuth(
  maxRoleLevel: UserRoleLevel | number = USER_ROLE_LEVELS.MEMBER
): Promise<RequireApiAuthResult> {
  try {
    const headerStore = await headers();
    const authorization = headerStore.get('authorization');
    const bearerToken = authorization?.startsWith('Bearer ')
      ? authorization.slice(7).trim()
      : null;

    const supabase = bearerToken
      ? createStatelessClient()
      : await createClient();

    const {
      data: { user },
      error: authError,
    } = bearerToken
      ? await supabase.auth.getUser(bearerToken)
      : await supabase.auth.getUser();

    if (authError || !user) {
      return failAuth(
        'Authentication required. Please sign in.',
        401,
        'UNAUTHORIZED'
      );
    }

    const adminSupabase = createAdminClient();
    const { data: profileRow, error: profileError } = await adminSupabase
      .from('users')
      .select(
        'id, email, full_name, role_level, role_name, phone, is_active, created_at, updated_at'
      )
      .eq('id', user.id)
      .maybeSingle();

    if (profileError) {
      return failAuth(
        'Unable to verify user permissions.',
        403,
        'PROFILE_LOOKUP_FAILED'
      );
    }

    const profile: UserProfile = profileRow
      ? (profileRow as UserProfile)
      : {
          id: user.id,
          email: user.email ?? '',
          full_name:
            (user.user_metadata?.full_name as string | undefined) ??
            user.email ??
            'Library Member',
          role_level: USER_ROLE_LEVELS.MEMBER,
          role_name: USER_ROLE_LABELS[USER_ROLE_LEVELS.MEMBER],
          phone: null,
          is_active: true,
          created_at: user.created_at,
          updated_at: user.created_at,
        };

    if (!profile.is_active) {
      return failAuth(
        'Your account has been deactivated. Contact an administrator.',
        403,
        'ACCOUNT_INACTIVE'
      );
    }

    if (profile.role_level > maxRoleLevel) {
      return failAuth(
        'You do not have sufficient permissions to perform this action.',
        403,
        'FORBIDDEN'
      );
    }

    return {
      user,
      profile,
      supabase,
      adminSupabase,
      isStaff: profile.role_level <= USER_ROLE_LEVELS.COORDINATOR,
      errorResponse: null,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Authentication check failed.';
    return failAuth(message, 401, 'AUTH_ERROR');
  }
}

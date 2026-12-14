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
  parsePagination,
  USER_ROLE_LABELS,
  USER_ROLE_LEVELS,
  validateUserCreatePayload,
  validateUserRoleLevel,
} from '@/lib/validation';
import type { UserProfile, UserRoleLevel } from '@/types/database';

export async function GET(request: NextRequest) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.ADMIN);
  if (auth.errorResponse) return auth.errorResponse;

  const adminSupabase = createAdminClient();
  const searchParams = request.nextUrl.searchParams;
  const roleParam = searchParams.get('role_level');
  const activeParam = searchParams.get('is_active');
  const search = searchParams.get('search')?.trim();
  const { page, limit, from, to } = parsePagination(searchParams);

  let roleFilter: UserRoleLevel | null = null;
  if (roleParam !== null && roleParam !== '') {
    const roleRes = validateUserRoleLevel(roleParam);
    if (!roleRes.ok) {
      return apiError(roleRes.error, 400, 'INVALID_ROLE_LEVEL', roleRes.details);
    }
    roleFilter = roleRes.data;
  }

  try {
    let query = adminSupabase
      .from('users')
      .select(
        'id, email, full_name, role_level, role_name, phone, is_active, created_at, updated_at',
        { count: 'exact' }
      )
      .order('created_at', { ascending: false })
      .range(from, to);

    if (roleFilter !== null) {
      query = query.eq('role_level', roleFilter);
    }
    if (activeParam === 'true' || activeParam === 'false') {
      query = query.eq('is_active', activeParam === 'true');
    }
    if (search) {
      const escaped = search.replace(/[%_,()]/g, ' ').trim();
      if (escaped) {
        query = query.or(
          `full_name.ilike.%${escaped}%,email.ilike.%${escaped}%`
        );
      }
    }

    const { data, count, error } = await query;

    if (error) {
      return apiError(
        `Failed to fetch users: ${error.message}`,
        500,
        'USERS_FETCH_ERROR'
      );
    }

    const users = (data ?? []) as UserProfile[];

    return apiSuccess({
      users,
      pagination: {
        page,
        limit,
        total: count ?? users.length,
      },
    });
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'USERS_FETCH_ERROR');
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiAuth(USER_ROLE_LEVELS.ADMIN);
  if (auth.errorResponse) return auth.errorResponse;

  const { data: rawBody, error: bodyError } = await parseJsonBody(request);
  if (bodyError) return bodyError;

  const validation = validateUserCreatePayload(rawBody);
  if (!validation.ok) {
    return apiError(
      validation.error,
      400,
      'VALIDATION_ERROR',
      validation.details
    );
  }

  const adminSupabase = createAdminClient();
  const payload = validation.data;
  const roleName = USER_ROLE_LABELS[payload.role_level];

  try {
    const { data: existingProfile } = await adminSupabase
      .from('users')
      .select('id')
      .eq('email', payload.email)
      .maybeSingle();

    if (existingProfile) {
      return apiError(
        'A user with this email address already exists.',
        409,
        'DUPLICATE_USER_EMAIL'
      );
    }

    const { data: authCreated, error: authCreateError } =
      await adminSupabase.auth.admin.createUser({
        email: payload.email,
        password: payload.password,
        email_confirm: true,
        user_metadata: {
          full_name: payload.full_name,
          role_level: payload.role_level,
          role_name: roleName,
        },
      });

    if (authCreateError || !authCreated.user) {
      const msg = authCreateError?.message ?? 'Failed to provision auth user.';
      const status = msg.toLowerCase().includes('already') ? 409 : 500;
      return apiError(msg, status, 'AUTH_PROVISION_ERROR');
    }

    const userId = authCreated.user.id;

    const { data: profile, error: profileError } = await adminSupabase
      .from('users')
      .upsert(
        {
          id: userId,
          email: payload.email,
          full_name: payload.full_name,
          role_level: payload.role_level,
          role_name: roleName,
          phone: payload.phone,
          is_active: payload.is_active,
        },
        { onConflict: 'id' }
      )
      .select(
        'id, email, full_name, role_level, role_name, phone, is_active, created_at, updated_at'
      )
      .single();

    if (profileError || !profile) {
      await adminSupabase.auth.admin.deleteUser(userId);
      return apiError(
        `Failed to create user profile: ${profileError?.message ?? 'Unknown error'}`,
        500,
        'USER_PROFILE_CREATE_ERROR'
      );
    }

    return apiSuccess({ user: profile as UserProfile }, 201);
  } catch (err) {
    return apiError(getErrorMessage(err), 500, 'USER_CREATE_ERROR');
  }
}

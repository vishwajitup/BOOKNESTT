import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { getSupabasePublicEnv } from '@/lib/supabase/env';
import { ALL_ROLE_TYPES, roleLabel } from '@/lib/db';

export interface SessionUser {
  id: number;
  auth_user_id?: string | null;
  name: string;
  username: string;
  email?: string | null;
  institution?: string | null;
  type: number; // 1 = Admin/Librarian, 2 = School Coordinator, 3 = Community Member, 4 = Student, 5 = Professor
}

export { roleLabel };

function hasSupabaseConfig(): boolean {
  return Boolean(getSupabasePublicEnv());
}

/**
 * Resolves the authenticated Supabase SSR client and normalized BookNest SessionUser
 * from the `users` profile table (falling back to server-controlled JWT app_metadata).
 */
async function resolveSessionContext() {
  if (!hasSupabaseConfig()) {
    // Ensure Next.js treats session-gated routes as dynamic even when built without .env.
    await cookies();
    return null;
  }

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) return null;

    const { data: profile, error: profileError } = await supabase
      .from('users')
      .select('id, auth_user_id, name, username, email, institution, type')
      .eq('auth_user_id', user.id)
      .maybeSingle();

    if (profileError) {
      console.error('[BookNest] Profile lookup warning:', profileError.message);
    }

    const appRole = Number(user.app_metadata?.role_type);
    const rawRoleType = appRole === 1 ? 1 : Number(profile?.type ?? (appRole || 3));
    const normalizedType = (ALL_ROLE_TYPES as readonly number[]).includes(rawRoleType)
      ? rawRoleType
      : 3;

    const sessionUser: SessionUser = {
      id: Number(profile?.id ?? 0),
      auth_user_id: profile?.auth_user_id ?? user.id,
      name: profile?.name ?? String(user.user_metadata?.name || user.email || 'Member'),
      username:
        profile?.username ??
        String(user.user_metadata?.username || user.email?.split('@')[0] || 'member'),
      email: profile?.email ?? user.email ?? null,
      institution:
        profile?.institution ?? String(user.user_metadata?.institution || 'Community Hub'),
      type: normalizedType,
    };

    return { supabase, user: sessionUser };
  } catch (err) {
    console.error('[BookNest] Session resolution error:', err);
    return null;
  }
}

export async function getSessionUser(): Promise<SessionUser | null> {
  const ctx = await resolveSessionContext();
  return ctx?.user ?? null;
}

export async function requireApiAuth(maxRole = 5) {
  const ctx = await resolveSessionContext();
  if (!ctx) {
    return {
      errorResponse: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    } as const;
  }

  if (ctx.user.type > maxRole) {
    return {
      errorResponse: NextResponse.json(
        { error: maxRole === 1 ? 'Admin role required' : 'Forbidden' },
        { status: 403 }
      ),
    } as const;
  }

  return ctx;
}

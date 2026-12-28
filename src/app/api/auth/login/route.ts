import { NextResponse } from 'next/server';
import { ALL_ROLE_TYPES } from '@/lib/db';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { getSupabasePublicEnv } from '@/lib/supabase/env';
import { cleanText, isValidEmail, parseJsonBody } from '@/lib/validation';

const DEFAULT_ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL?.trim().toLowerCase() || 'vishwajit.patil@booknest.app'
);

const ADMIN_ALIASES: Record<string, string> = {
  'vishwajit patil': 'vishwajit.patil@booknest.app',
  'vishwajit.patil': 'vishwajit.patil@booknest.app',
  vishwajitpatil: 'vishwajitpatil@booknest.app',
  vishwajit: 'vishwajitpatil@booknest.app',
  mithunmk: 'mithunmk@booknest.app',
  mithun: 'mithunmk@booknest.app',
  admin: DEFAULT_ADMIN_EMAIL,
};

export async function POST(req: Request) {
  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const portal = body.portal === 'admin' ? 'admin' : 'user';
  const rawIdentifier = cleanText(body.email || body.identifier || body.username, 120);
  const password = typeof body.password === 'string' ? body.password : '';

  if (!rawIdentifier || !password) {
    return NextResponse.json(
      { error: 'Please enter both login identifier and password.' },
      { status: 400 }
    );
  }

  if (password.length > 128) {
    return NextResponse.json(
      { error: 'Password exceeds maximum allowed length.' },
      { status: 400 }
    );
  }

  const lowered = rawIdentifier.toLowerCase();
  let resolvedEmail = lowered;

  if (portal === 'admin') {
    if (ADMIN_ALIASES[lowered]) {
      resolvedEmail = ADMIN_ALIASES[lowered];
    } else if (!isValidEmail(lowered)) {
      return NextResponse.json(
        {
          error:
            'Invalid admin credentials. Please check the administrator name or email and password.',
        },
        { status: 401 }
      );
    }
  } else if (!isValidEmail(lowered)) {
    return NextResponse.json(
      { error: 'Please enter a valid registered email address for your BookNest account.' },
      { status: 400 }
    );
  }

  if (!getSupabasePublicEnv()) {
    return NextResponse.json(
      { error: 'Supabase authentication service is not configured.' },
      { status: 503 }
    );
  }

  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: resolvedEmail,
      password,
    });

    if (error || !data.user) {
      const msg = error?.message?.toLowerCase() || '';
      if (error?.status === 429 || msg.includes('rate limit')) {
        return NextResponse.json(
          { error: 'Too many sign-in attempts. Please wait a moment and try again.' },
          { status: 429 }
        );
      }
      if (msg.includes('email not confirmed')) {
        return NextResponse.json(
          { error: 'Please verify your email address before signing in.' },
          { status: 401 }
        );
      }
      return NextResponse.json(
        { error: 'Invalid email/name or password. Please verify your credentials.' },
        { status: 401 }
      );
    }

    let { data: profile } = await supabase
      .from('users')
      .select('id, auth_user_id, name, username, email, institution, type')
      .eq('auth_user_id', data.user.id)
      .maybeSingle();

    // Link existing pre-seeded profile row by verified email if auth_user_id was null
    if (!profile && data.user.email) {
      const adminClient = createAdminClient();
      if (adminClient) {
        const { data: emailProfile } = await adminClient
          .from('users')
          .select('id, auth_user_id, name, username, email, institution, type')
          .eq('email', data.user.email.toLowerCase())
          .is('auth_user_id', null)
          .maybeSingle();

        if (emailProfile) {
          await adminClient
            .from('users')
            .update({ auth_user_id: data.user.id })
            .eq('id', emailProfile.id);
          profile = { ...emailProfile, auth_user_id: data.user.id };
        }
      }
    }

    const appRole = Number(data.user.app_metadata?.role_type);
    const rawRoleType = appRole === 1 ? 1 : Number(profile?.type ?? (appRole || 3));
    const userType = (ALL_ROLE_TYPES as readonly number[]).includes(rawRoleType) ? rawRoleType : 3;

    if (portal === 'admin' && userType !== 1) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: 'Administrator privileges required for the Admin portal. Please use User Login.' },
        { status: 403 }
      );
    }

    if (portal === 'user' && userType === 1) {
      await supabase.auth.signOut();
      return NextResponse.json(
        { error: 'Administrator accounts must sign in through the Admin Login portal.' },
        { status: 403 }
      );
    }

    return NextResponse.json({
      user: {
        id: Number(profile?.id ?? 0),
        name: profile?.name ?? String(data.user.user_metadata?.name || data.user.email || 'Member'),
        username:
          profile?.username ??
          String(data.user.user_metadata?.username || data.user.email?.split('@')[0] || 'member'),
        email: profile?.email ?? data.user.email ?? resolvedEmail,
        institution:
          profile?.institution ?? String(data.user.user_metadata?.institution || 'Community Hub'),
        type: userType,
      },
    });
  } catch (err) {
    console.error('[BookNest Login] Unexpected auth error:', err);
    return NextResponse.json(
      { error: 'Unable to reach Supabase authentication service. Check environment URL and keys.' },
      { status: 503 }
    );
  }
}

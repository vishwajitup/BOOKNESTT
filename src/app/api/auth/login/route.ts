import { NextResponse } from 'next/server';
import { ALL_ROLE_TYPES } from '@/lib/db';
import { createClient } from '@/lib/supabase/server';
import { cleanText, isValidEmail, parseJsonBody } from '@/lib/validation';

const ADMIN_ALIASES: Record<string, string> = {
  'vishwajit patil': 'vishwajit.patil@booknest.app',
  'vishwajit.patil': 'vishwajit.patil@booknest.app',
  vishwajit: 'vishwajit.patil@booknest.app',
  admin: 'vishwajit.patil@booknest.app',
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
        { error: 'Invalid admin credentials. Please check the administrator name or email and password.' },
        { status: 401 }
      );
    }
  } else if (!isValidEmail(lowered)) {
    return NextResponse.json(
      { error: 'Please enter a valid registered email address for your BookNest account.' },
      { status: 400 }
    );
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return NextResponse.json(
      { error: 'Supabase authentication service is not configured.' },
      { status: 503 }
    );
  }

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

  const { data: profile } = await supabase
    .from('users')
    .select('id, name, username, email, institution, type')
    .eq('auth_user_id', data.user.id)
    .maybeSingle();

  const rawRoleType = Number(profile?.type ?? data.user.app_metadata?.role_type ?? 3);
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
      username: profile?.username ?? String(data.user.user_metadata?.username || 'member'),
      email: profile?.email ?? data.user.email ?? resolvedEmail,
      institution: profile?.institution ?? 'Community Hub',
      type: userType,
    },
  });
}

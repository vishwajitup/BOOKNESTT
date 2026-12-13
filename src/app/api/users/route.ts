import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { ALL_ROLE_TYPES } from '@/lib/db';
import { createAdminClient, createStatelessClient } from '@/lib/supabase/server';
import { cleanText, isValidEmail, parseJsonBody } from '@/lib/validation';

export async function GET() {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { data: users, error } = await supabase
    .from('users')
    .select('id, name, username, email, institution, type')
    .order('id', { ascending: true })
    .range(0, 4999);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({
    users: (users ?? []).map((u) => ({
      id: Number(u.id),
      name: u.name,
      username: u.username,
      email: u.email ?? '',
      institution: u.institution ?? 'Community Hub',
      type: Number(u.type),
    })),
  });
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const name = cleanText(body.name, 100);
  const username = cleanText(body.username, 50).toLowerCase().replace(/[^a-z0-9._-\s]/g, '');
  const email =
    cleanText(body.email, 120).toLowerCase() ||
    `${username.replace(/\s+/g, '.')}@booknest.app`;
  const institution = cleanText(body.institution || 'Community Hub', 120) || 'Community Hub';
  const password = String(body.password ?? '');
  const numericType = Number(body.type);
  const type = (ALL_ROLE_TYPES as readonly number[]).includes(numericType) ? numericType : 3;

  if (name.length < 2 || username.length < 2) {
    return NextResponse.json(
      { error: 'Full name and username must each be at least 2 characters.' },
      { status: 400 }
    );
  }
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: 'Please provide a valid email address.' }, { status: 400 });
  }
  if (password.trim().length < 6 || password.length > 72) {
    return NextResponse.json(
      { error: 'Initial password must be between 6 and 72 characters.' },
      { status: 400 }
    );
  }

  const adminClient = createAdminClient();
  let authUserId: string | null = null;
  let needsEmailConfirm = false;

  if (adminClient) {
    const { data, error } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        name,
        username,
        institution,
        requested_role: ['2', '3', '4', '5'].includes(String(type)) ? String(type) : '3',
      },
      app_metadata: {
        role_type: type,
      },
    });
    if (error || !data.user) {
      return NextResponse.json(
        { error: error?.message || 'Unable to provision Supabase user.' },
        { status: 400 }
      );
    }
    authUserId = data.user.id;
  } else {
    const stateless = createStatelessClient();
    const { data, error } = await stateless.auth.signUp({
      email,
      password,
      options: {
        data: {
          name,
          username,
          institution,
          requested_role: ['2', '3', '4', '5'].includes(String(type)) ? String(type) : '3',
        },
      },
    });

    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('rate limit') || error.status === 429) {
        return NextResponse.json(
          {
            error:
              'Supabase built-in email limit reached (2/hr). Disable "Confirm email" in Supabase Auth Providers or set SUPABASE_SECRET_KEY to create unlimited confirmed users directly.',
          },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (!data.user) {
      return NextResponse.json({ error: 'Unable to provision Supabase user.' }, { status: 400 });
    }
    authUserId = data.user.id;
    needsEmailConfirm = !data.session;

    if (type === 1) {
      await supabase.from('users').update({ type: 1 }).eq('auth_user_id', authUserId);
    }
  }

  const { data: created } = await supabase
    .from('users')
    .select('id, name, username, email, institution, type')
    .eq('auth_user_id', authUserId)
    .maybeSingle();

  return NextResponse.json(
    {
      user: created ?? { id: 0, name, username, email, institution, type },
      emailConfirmationSent: needsEmailConfirm,
    },
    { status: 201 }
  );
}

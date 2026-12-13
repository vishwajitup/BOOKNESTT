import { NextResponse } from 'next/server';
import { createAdminClient, createClient } from '@/lib/supabase/server';
import { cleanText, isValidEmail, parseJsonBody } from '@/lib/validation';

export async function POST(req: Request) {
  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const name = cleanText(body.name, 100);
  const email = cleanText(body.email, 120).toLowerCase();
  const rawUsername = cleanText(body.username, 60).toLowerCase();
  const institution = cleanText(body.institution || 'Community Reader', 120) || 'Community Reader';
  const password = typeof body.password === 'string' ? body.password : '';

  const hasExplicitRole = body.role !== undefined && body.role !== null && String(body.role).trim() !== '';
  const roleStr = hasExplicitRole ? String(body.role).trim() : '3';
  if (!['2', '3', '4', '5'].includes(roleStr)) {
    return NextResponse.json(
      { error: 'Please select a valid member role (School Coordinator, Community Member, Student, or Professor).' },
      { status: 400 }
    );
  }
  const requestedRole = roleStr;

  if (name.length < 2) {
    return NextResponse.json(
      { error: 'Full name must be at least 2 characters.' },
      { status: 400 }
    );
  }

  if (!isValidEmail(email)) {
    return NextResponse.json(
      { error: 'Please provide a valid email address.' },
      { status: 400 }
    );
  }

  if (password.trim().length < 6 || password.length > 72) {
    return NextResponse.json(
      { error: 'Password must be between 6 and 72 characters.' },
      { status: 400 }
    );
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    return NextResponse.json(
      { error: 'Supabase authentication service is not configured.' },
      { status: 503 }
    );
  }

  const baseSlug =
    rawUsername.replace(/[^a-z0-9._-]/g, '') ||
    email.split('@')[0].replace(/[^a-z0-9._-]/g, '') ||
    'member';

  const supabase = await createClient();
  const adminClient = createAdminClient();

  if (adminClient) {
    const { data: created, error: adminErr } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        name,
        username: baseSlug,
        institution,
        requested_role: requestedRole,
      },
      app_metadata: {
        role_type: Number(requestedRole),
      },
    });

    if (adminErr) {
      const msg = adminErr.message.toLowerCase();
      if (msg.includes('already') || msg.includes('exists') || msg.includes('registered')) {
        return NextResponse.json(
          { error: 'An account with this email is already registered. Please sign in.' },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: adminErr.message }, { status: 400 });
    }

    if (created.user) {
      const { error: signInErr } = await supabase.auth.signInWithPassword({ email, password });
      if (!signInErr) {
        const { data: profile } = await supabase
          .from('users')
          .select('id, name, username, email, institution, type')
          .eq('auth_user_id', created.user.id)
          .maybeSingle();

        return NextResponse.json(
          {
            ok: true,
            sessionActive: true,
            user: {
              id: Number(profile?.id ?? 0),
              name: profile?.name ?? name,
              username: profile?.username ?? baseSlug,
              email,
              institution: profile?.institution ?? institution,
              type: Number(profile?.type ?? Number(requestedRole)),
            },
          },
          { status: 201 }
        );
      }

      return NextResponse.json(
        {
          ok: true,
          sessionActive: false,
          message: 'Account created! Please sign in with your new credentials.',
        },
        { status: 201 }
      );
    }
  }

  const reqUrl = new URL(req.url);
  const forwardedHost = req.headers.get('x-forwarded-host');
  const forwardedProto = req.headers.get('x-forwarded-proto') || 'https';
  const origin = forwardedHost ? `${forwardedProto}://${forwardedHost}` : reqUrl.origin;

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${origin}/auth/callback`,
      data: {
        name,
        username: baseSlug,
        institution,
        requested_role: requestedRole,
      },
    },
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes('already registered') || msg.includes('already exists')) {
      return NextResponse.json(
        { error: 'An account with this email is already registered. Please sign in.' },
        { status: 409 }
      );
    }
    if (msg.includes('rate limit') || error.status === 429) {
      return NextResponse.json(
        {
          error:
            'Supabase built-in email limit (2 emails/hour) was reached. Disable "Confirm email" in Supabase Dashboard (Authentication → Sign In / Providers → Email) or set SUPABASE_SECRET_KEY / Custom SMTP to allow unlimited instant signups.',
        },
        { status: 429 }
      );
    }
    if (msg.includes('not authorized') || msg.includes('email_address_not_authorized')) {
      return NextResponse.json(
        {
          error:
            'Supabase built-in SMTP only sends confirmation emails to project team members. Turn OFF "Confirm email" in Supabase Dashboard (Authentication → Providers → Email) or configure Custom SMTP / SUPABASE_SECRET_KEY for unlimited public users.',
        },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return NextResponse.json(
      { error: 'An account with this email is already registered. Please sign in.' },
      { status: 409 }
    );
  }

  if (data.session && data.user) {
    const { data: profile } = await supabase
      .from('users')
      .select('id, name, username, email, institution, type')
      .eq('auth_user_id', data.user.id)
      .maybeSingle();

    return NextResponse.json(
      {
        ok: true,
        sessionActive: true,
        user: {
          id: Number(profile?.id ?? 0),
          name: profile?.name ?? name,
          username: profile?.username ?? baseSlug,
          email,
          institution: profile?.institution ?? institution,
          type: Number(profile?.type ?? Number(requestedRole)),
        },
      },
      { status: 201 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      sessionActive: false,
      message:
        'Account registered! Please verify your email inbox (or turn off "Confirm email" in Supabase Auth Providers for instant sign-in).',
    },
    { status: 201 }
  );
}

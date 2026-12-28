import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { ALL_ROLE_TYPES } from '@/lib/db';
import { createAdminClient } from '@/lib/supabase/server';
import {
  cleanText,
  formatDbError,
  isValidEmail,
  parseJsonBody,
  parsePositiveInt,
  parseStatusCode,
  sanitizeUsername,
} from '@/lib/validation';

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase, user } = auth;

  const { id } = await context.params;
  const targetId = parsePositiveInt(id);
  if (!targetId) return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 });

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const { data: existing, error: fetchErr } = await supabase
    .from('users')
    .select('id, auth_user_id, name, username, email, institution, type')
    .eq('id', targetId)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  if (!existing) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

  const nextName = body.name !== undefined ? cleanText(body.name, 100) : String(existing.name);
  const nextUsername =
    body.username !== undefined
      ? sanitizeUsername(body.username, 50)
      : String(existing.username);
  const nextEmail =
    body.email !== undefined
      ? cleanText(body.email, 120).toLowerCase()
      : existing.email
        ? String(existing.email).toLowerCase()
        : '';
  const nextInst =
    body.institution !== undefined
      ? cleanText(body.institution, 120) || 'Community Hub'
      : String(existing.institution ?? 'Community Hub');

  let numericType = Number(existing.type);
  if (body.type !== undefined) {
    const parsedType = parseStatusCode(body.type, ALL_ROLE_TYPES);
    if (parsedType === null) {
      return NextResponse.json({ error: 'Invalid role selection.' }, { status: 400 });
    }
    numericType = parsedType;
  }

  if (nextName.length < 2 || nextUsername.length < 2) {
    return NextResponse.json(
      { error: 'Name and username must each be at least 2 valid characters.' },
      { status: 400 }
    );
  }
  if (nextEmail && !isValidEmail(nextEmail)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }
  if (targetId === user.id && numericType !== 1) {
    return NextResponse.json(
      { error: 'Cannot remove Administrator privileges from the active session.' },
      { status: 400 }
    );
  }

  const { error } = await supabase
    .from('users')
    .update({
      name: nextName,
      username: nextUsername,
      email: nextEmail || existing.email,
      institution: nextInst,
      type: numericType,
    })
    .eq('id', targetId);

  if (error) {
    const mapped = formatDbError(error, 'Failed to update user account.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  // Keep Supabase Auth JWT metadata in sync when admin secret key is available.
  const adminClient = createAdminClient();
  if (adminClient && existing.auth_user_id) {
    await adminClient.auth.admin
      .updateUserById(String(existing.auth_user_id), {
        app_metadata: { role_type: numericType },
        user_metadata: {
          name: nextName,
          username: nextUsername,
          institution: nextInst,
        },
      })
      .catch(() => {});
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase, user } = auth;

  const { id } = await context.params;
  const targetId = parsePositiveInt(id);
  if (!targetId) return NextResponse.json({ error: 'Invalid user ID.' }, { status: 400 });

  if (targetId === user.id) {
    return NextResponse.json(
      { error: 'Cannot delete the currently logged-in account.' },
      { status: 400 }
    );
  }

  const { data: existing, error: fetchErr } = await supabase
    .from('users')
    .select('id, auth_user_id')
    .eq('id', targetId)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  if (!existing) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

  const { error, data } = await supabase.from('users').delete().eq('id', targetId).select('id');
  if (error) {
    const mapped = formatDbError(error, 'Failed to remove user.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
  if (!data?.length) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

  // Also revoke the Auth user so they cannot continue signing in via JWT metadata fallback.
  const adminClient = createAdminClient();
  if (adminClient && existing.auth_user_id) {
    await adminClient.auth.admin.deleteUser(String(existing.auth_user_id)).catch(() => {});
  }

  return NextResponse.json({ ok: true });
}

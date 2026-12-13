import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { ALL_ROLE_TYPES } from '@/lib/db';
import { cleanText, isValidEmail, parseJsonBody, parsePositiveInt } from '@/lib/validation';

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

  const { data: existing } = await supabase
    .from('users')
    .select('id, name, username, email, institution, type')
    .eq('id', targetId)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: 'User not found.' }, { status: 404 });

  const nextName = body.name !== undefined ? cleanText(body.name, 100) : existing.name;
  const nextUsername = body.username !== undefined ? cleanText(body.username, 50).toLowerCase() : existing.username;
  const nextEmail = body.email !== undefined ? cleanText(body.email, 120).toLowerCase() : existing.email;
  const nextInst = body.institution !== undefined ? cleanText(body.institution, 120) : existing.institution;
  const numericType = body.type !== undefined ? Number(body.type) : Number(existing.type);

  if (nextName.length < 2 || nextUsername.length < 2) {
    return NextResponse.json({ error: 'Name and username are required.' }, { status: 400 });
  }
  if (nextEmail && !isValidEmail(nextEmail)) {
    return NextResponse.json({ error: 'Please enter a valid email address.' }, { status: 400 });
  }
  if (!(ALL_ROLE_TYPES as readonly number[]).includes(numericType)) {
    return NextResponse.json({ error: 'Invalid role selection.' }, { status: 400 });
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
      email: nextEmail,
      institution: nextInst,
      type: numericType,
    })
    .eq('id', targetId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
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

  const { error, data } = await supabase.from('users').delete().eq('id', targetId).select('id');
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data?.length) return NextResponse.json({ error: 'User not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

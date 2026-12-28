import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  cleanText,
  DONOR_TYPES,
  formatDbError,
  isValidEmail,
  isValidPhone,
  parseJsonBody,
  parsePositiveInt,
} from '@/lib/validation';

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(2);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const donorId = parsePositiveInt(id);
  if (!donorId) return NextResponse.json({ error: 'Invalid donor ID.' }, { status: 400 });

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const donorType = cleanText(body.donor_type, 30);
  const name = cleanText(body.name, 100);
  const address = cleanText(body.address, 150);
  const contact = cleanText(body.contact, 20);
  const email = cleanText(body.email, 100).toLowerCase();

  if (!DONOR_TYPES.includes(donorType as (typeof DONOR_TYPES)[number])) {
    return NextResponse.json({ error: 'Please select a valid donor type.' }, { status: 400 });
  }
  if (name.length < 2 || address.length < 2) {
    return NextResponse.json({ error: 'Donor name and address are required.' }, { status: 400 });
  }
  if (!isValidPhone(contact)) {
    return NextResponse.json(
      { error: 'Please enter a valid contact phone number (7-15 digits).' },
      { status: 400 }
    );
  }
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: 'Please enter a valid donor email address.' }, { status: 400 });
  }

  const { data, error } = await supabase
    .from('donors')
    .update({ donor_type: donorType, name, address, contact, email })
    .eq('id', donorId)
    .select('id');

  if (error) {
    const mapped = formatDbError(error, 'Failed to update donor.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
  if (!data?.length) return NextResponse.json({ error: 'Donor not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const donorId = parsePositiveInt(id);
  if (!donorId) return NextResponse.json({ error: 'Invalid donor ID.' }, { status: 400 });

  const { error, data } = await supabase.from('donors').delete().eq('id', donorId).select('id');
  if (error) {
    const mapped = formatDbError(
      error,
      'Cannot delete donor because donation records are linked to this donor.'
    );
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
  if (!data?.length) return NextResponse.json({ error: 'Donor not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

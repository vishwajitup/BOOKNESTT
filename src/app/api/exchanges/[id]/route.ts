import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { cleanText, isIsoDate, parseJsonBody, parsePositiveInt } from '@/lib/validation';

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(2);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const exchId = parsePositiveInt(id);
  if (!exchId) return NextResponse.json({ error: 'Invalid exchange ID.' }, { status: 400 });

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const { data: existing } = await supabase
    .from('book_exchanges')
    .select('id, offered_book_id, requested_book_id, requester_name, partner_name, status, exchange_date')
    .eq('id', exchId)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: 'Exchange record not found.' }, { status: 404 });

  const offeredBookId =
    body.offered_book_id !== undefined ? parsePositiveInt(body.offered_book_id) : Number(existing.offered_book_id);
  const requestedBookId =
    body.requested_book_id !== undefined ? parsePositiveInt(body.requested_book_id) : Number(existing.requested_book_id);
  const status = body.status !== undefined ? Number(body.status) : Number(existing.status);
  const exchangeDate =
    body.exchange_date !== undefined ? cleanText(body.exchange_date, 10) : String(existing.exchange_date).slice(0, 10);

  if (!offeredBookId || !requestedBookId || offeredBookId === requestedBookId) {
    return NextResponse.json({ error: 'Offered and requested books must be two distinct valid titles.' }, { status: 400 });
  }
  if (![0, 1, 2].includes(status)) {
    return NextResponse.json({ error: 'Invalid exchange status.' }, { status: 400 });
  }
  if (!isIsoDate(exchangeDate)) {
    return NextResponse.json({ error: 'Invalid exchange date (YYYY-MM-DD).' }, { status: 400 });
  }

  const { error } = await supabase
    .from('book_exchanges')
    .update({
      offered_book_id: offeredBookId,
      requested_book_id: requestedBookId,
      requester_name: body.requester_name !== undefined ? cleanText(body.requester_name, 100) : existing.requester_name,
      partner_name: body.partner_name !== undefined ? cleanText(body.partner_name, 100) : existing.partner_name,
      status,
      exchange_date: exchangeDate,
    })
    .eq('id', exchId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const exchId = parsePositiveInt(id);
  if (!exchId) return NextResponse.json({ error: 'Invalid ID.' }, { status: 400 });

  const { error, data } = await supabase.from('book_exchanges').delete().eq('id', exchId).select('id');
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  if (!data?.length) return NextResponse.json({ error: 'Exchange record not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

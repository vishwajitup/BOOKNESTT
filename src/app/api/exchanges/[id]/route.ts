import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  cleanText,
  formatDbError,
  isIsoDate,
  parseJsonBody,
  parsePositiveInt,
  parseStatusCode,
  safeDateSlice,
} from '@/lib/validation';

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

  const { data: existing, error: fetchErr } = await supabase
    .from('book_exchanges')
    .select(
      'id, offered_book_id, requested_book_id, requester_name, partner_name, status, exchange_date'
    )
    .eq('id', exchId)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  if (!existing) return NextResponse.json({ error: 'Exchange record not found.' }, { status: 404 });

  const offeredBookId =
    body.offered_book_id !== undefined
      ? parsePositiveInt(body.offered_book_id)
      : Number(existing.offered_book_id);
  const requestedBookId =
    body.requested_book_id !== undefined
      ? parsePositiveInt(body.requested_book_id)
      : Number(existing.requested_book_id);

  let status = Number(existing.status);
  if (body.status !== undefined) {
    const parsedStatus = parseStatusCode(body.status, [0, 1, 2]);
    if (parsedStatus === null) {
      return NextResponse.json({ error: 'Invalid exchange status.' }, { status: 400 });
    }
    status = parsedStatus;
  }

  const fallbackDate = safeDateSlice(existing.exchange_date, new Date().toISOString().slice(0, 10));
  const exchangeDate =
    body.exchange_date !== undefined ? cleanText(body.exchange_date, 10) : fallbackDate;

  const requesterName =
    body.requester_name !== undefined
      ? cleanText(body.requester_name, 100)
      : String(existing.requester_name);
  const partnerName =
    body.partner_name !== undefined
      ? cleanText(body.partner_name, 100)
      : String(existing.partner_name);

  if (!offeredBookId || !requestedBookId || offeredBookId === requestedBookId) {
    return NextResponse.json(
      { error: 'Offered and requested books must be two distinct valid titles.' },
      { status: 400 }
    );
  }
  if (requesterName.length < 2 || partnerName.length < 2) {
    return NextResponse.json(
      { error: 'Requester and partner names must each be at least 2 characters.' },
      { status: 400 }
    );
  }
  if (!isIsoDate(exchangeDate)) {
    return NextResponse.json({ error: 'Invalid exchange date (YYYY-MM-DD).' }, { status: 400 });
  }

  if (
    offeredBookId !== Number(existing.offered_book_id) ||
    requestedBookId !== Number(existing.requested_book_id)
  ) {
    const { data: matchedBooks, error: bookErr } = await supabase
      .from('books')
      .select('id')
      .in('id', [offeredBookId, requestedBookId]);

    if (bookErr) return NextResponse.json({ error: bookErr.message }, { status: 500 });
    if ((matchedBooks ?? []).length < 2) {
      return NextResponse.json(
        { error: 'Both offered and requested books must exist in the BookNest catalog.' },
        { status: 404 }
      );
    }
  }

  const { error } = await supabase
    .from('book_exchanges')
    .update({
      offered_book_id: offeredBookId,
      requested_book_id: requestedBookId,
      requester_name: requesterName,
      partner_name: partnerName,
      status,
      exchange_date: exchangeDate,
    })
    .eq('id', exchId);

  if (error) {
    const mapped = formatDbError(error, 'Failed to update exchange.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const exchId = parsePositiveInt(id);
  if (!exchId) return NextResponse.json({ error: 'Invalid ID.' }, { status: 400 });

  const { error, data } = await supabase
    .from('book_exchanges')
    .delete()
    .eq('id', exchId)
    .select('id');

  if (error) {
    const mapped = formatDbError(error, 'Failed to delete exchange entry.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
  if (!data?.length) return NextResponse.json({ error: 'Exchange record not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}

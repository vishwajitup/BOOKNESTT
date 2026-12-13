import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { cleanText, isIsoDate, parseJsonBody, parsePositiveInt } from '@/lib/validation';

export async function GET() {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const [{ data: exchanges, error }, { data: books }] = await Promise.all([
    supabase
      .from('book_exchanges')
      .select('id, exchange_code, offered_book_id, requested_book_id, requester_name, partner_name, status, exchange_date')
      .order('id', { ascending: false }),
    supabase.from('books').select('id, title'),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const bookMap = new Map((books ?? []).map((b) => [Number(b.id), String(b.title)]));

  const formatted = (exchanges ?? []).map((ex) => ({
    id: Number(ex.id),
    exchange_code: ex.exchange_code,
    offered_book_id: Number(ex.offered_book_id),
    offered_book_title: bookMap.get(Number(ex.offered_book_id)) ?? 'Unknown Book',
    requested_book_id: Number(ex.requested_book_id),
    requested_book_title: bookMap.get(Number(ex.requested_book_id)) ?? 'Unknown Book',
    requester_name: ex.requester_name,
    partner_name: ex.partner_name,
    status: Number(ex.status),
    exchange_date: String(ex.exchange_date ?? '').slice(0, 10),
  }));

  return NextResponse.json({ exchanges: formatted });
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase, user } = auth;

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const offeredBookId = parsePositiveInt(body.offered_book_id);
  const requestedBookId = parsePositiveInt(body.requested_book_id);
  const requesterName = cleanText(body.requester_name, 100);
  const partnerName = cleanText(body.partner_name, 100);
  const rawStatus = body.status !== undefined ? Number(body.status) : 0;
  const status = user.type <= 2 && [0, 1, 2].includes(rawStatus) ? rawStatus : 0;
  const exchangeDate = cleanText(body.exchange_date || new Date().toISOString().slice(0, 10), 10);

  if (!offeredBookId || !requestedBookId || requesterName.length < 2 || partnerName.length < 2) {
    return NextResponse.json(
      { error: 'Offered book, requested book, requester name, and partner name are required.' },
      { status: 400 }
    );
  }
  if (offeredBookId === requestedBookId) {
    return NextResponse.json(
      { error: 'Offered book and requested book must be different titles.' },
      { status: 400 }
    );
  }
  if (!isIsoDate(exchangeDate)) {
    return NextResponse.json({ error: 'Exchange date must be a valid YYYY-MM-DD date.' }, { status: 400 });
  }

  const { data: matchedBooks } = await supabase
    .from('books')
    .select('id')
    .in('id', [offeredBookId, requestedBookId]);

  if ((matchedBooks ?? []).length < 2) {
    return NextResponse.json(
      { error: 'Both offered and requested books must exist in the BookNest catalog.' },
      { status: 404 }
    );
  }

  const exchangeCode =
    cleanText(body.exchange_code, 30) ||
    `EXC-2026-${String(Math.floor(100 + Math.random() * 900))}`;

  const { data: inserted, error } = await supabase
    .from('book_exchanges')
    .insert({
      exchange_code: exchangeCode,
      offered_book_id: offeredBookId,
      requested_book_id: requestedBookId,
      requester_name: requesterName,
      partner_name: partnerName,
      status,
      exchange_date: exchangeDate,
      created_by: user.auth_user_id ?? null,
    })
    .select('id')
    .single();

  if (error || !inserted) {
    return NextResponse.json({ error: error?.message || 'Failed to save exchange.' }, { status: 400 });
  }

  return NextResponse.json({ id: Number(inserted.id) }, { status: 201 });
}

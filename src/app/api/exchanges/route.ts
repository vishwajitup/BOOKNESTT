import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  cleanText,
  formatDbError,
  generateRefCode,
  isIsoDate,
  parseJsonBody,
  parsePositiveInt,
  parseStatusCode,
  safeDateSlice,
} from '@/lib/validation';

export async function GET() {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const [{ data: exchanges, error: exchangesErr }, { data: books, error: booksErr }] =
    await Promise.all([
      supabase
        .from('book_exchanges')
        .select(
          'id, exchange_code, offered_book_id, requested_book_id, requester_name, partner_name, status, exchange_date'
        )
        .order('id', { ascending: false })
        .range(0, 4999),
      supabase.from('books').select('id, title').range(0, 4999),
    ]);

  if (exchangesErr || booksErr) {
    return NextResponse.json(
      { error: exchangesErr?.message || booksErr?.message || 'Failed to load exchanges.' },
      { status: 500 }
    );
  }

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
    exchange_date: safeDateSlice(ex.exchange_date),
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

  let status = 0;
  if (body.status !== undefined && user.type <= 2) {
    const parsedStatus = parseStatusCode(body.status, [0, 1, 2]);
    if (parsedStatus === null) {
      return NextResponse.json({ error: 'Invalid exchange status code.' }, { status: 400 });
    }
    status = parsedStatus;
  }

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
    return NextResponse.json(
      { error: 'Exchange date must be a valid YYYY-MM-DD date.' },
      { status: 400 }
    );
  }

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

  const exchangeCode = cleanText(body.exchange_code, 30) || generateRefCode('EXC');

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
    const mapped = formatDbError(error, 'Failed to save exchange.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  return NextResponse.json({ id: Number(inserted.id) }, { status: 201 });
}

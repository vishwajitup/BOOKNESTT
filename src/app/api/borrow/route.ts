import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { cleanText, isIsoDate, parseJsonBody, parsePositiveInt } from '@/lib/validation';

export async function GET() {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const [{ data: borrows, error }, { data: books }] = await Promise.all([
    supabase
      .from('borrow_requests')
      .select('id, ref_code, member_name, institution, book_id, issue_date, due_date, return_date, status')
      .order('id', { ascending: false }),
    supabase.from('books').select('id, title, available_copies'),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const bookMap = new Map((books ?? []).map((b) => [Number(b.id), b]));

  const formatted = (borrows ?? []).map((br) => {
    const book = bookMap.get(Number(br.book_id));
    return {
      id: Number(br.id),
      ref_code: br.ref_code,
      member_name: br.member_name,
      institution: br.institution ?? '',
      book_id: Number(br.book_id),
      book_title: book?.title ?? 'Unknown Book',
      available_copies: Number(book?.available_copies ?? 0),
      issue_date: br.issue_date ? String(br.issue_date).slice(0, 10) : null,
      due_date: br.due_date ? String(br.due_date).slice(0, 10) : null,
      return_date: br.return_date ? String(br.return_date).slice(0, 10) : null,
      status: Number(br.status),
    };
  });

  return NextResponse.json({ borrow_requests: formatted });
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase, user } = auth;

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const bookId = parsePositiveInt(body.book_id);
  const memberName = cleanText(body.member_name, 100);
  const institution = cleanText(body.institution || 'Community Reader', 100) || 'Community Reader';
  const rawStatus = body.status !== undefined ? Number(body.status) : 0;
  const requestedStatus = user.type <= 2 && [0, 1, 2, 3].includes(rawStatus) ? rawStatus : 0;

  if (!bookId || memberName.length < 2) {
    return NextResponse.json({ error: 'Valid borrower name and book selection are required.' }, { status: 400 });
  }

  const issueDate = cleanText(body.issue_date || new Date().toISOString().slice(0, 10), 10);
  const dueDate = cleanText(
    body.due_date || new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString().slice(0, 10),
    10
  );

  if (!isIsoDate(issueDate) || !isIsoDate(dueDate)) {
    return NextResponse.json({ error: 'Issue date and due date must be valid YYYY-MM-DD dates.' }, { status: 400 });
  }
  if (dueDate < issueDate) {
    return NextResponse.json({ error: 'Due date must be on or after the issue date.' }, { status: 400 });
  }

  const { data: book } = await supabase
    .from('books')
    .select('id, available_copies')
    .eq('id', bookId)
    .maybeSingle();

  if (!book) return NextResponse.json({ error: 'Selected book not found.' }, { status: 404 });

  if (requestedStatus === 1 || requestedStatus === 3) {
    if (Number(book.available_copies) <= 0) {
      return NextResponse.json({ error: 'No available copies left for this book.' }, { status: 409 });
    }
    await supabase
      .from('books')
      .update({ available_copies: Number(book.available_copies) - 1 })
      .eq('id', bookId);
  }

  const refCode =
    cleanText(body.ref_code, 30) ||
    `LIB-2026-${String(Math.floor(100 + Math.random() * 900))}`;

  const { data: inserted, error } = await supabase
    .from('borrow_requests')
    .insert({
      ref_code: refCode,
      member_name: memberName,
      institution,
      book_id: bookId,
      issue_date: issueDate,
      due_date: dueDate,
      return_date: null,
      status: requestedStatus,
      created_by: user.auth_user_id ?? null,
    })
    .select('id')
    .single();

  if (error || !inserted) {
    return NextResponse.json({ error: error?.message || 'Failed to save borrow request.' }, { status: 400 });
  }

  return NextResponse.json({ id: Number(inserted.id) }, { status: 201 });
}

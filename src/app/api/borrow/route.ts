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

  const [{ data: borrows, error: borrowsErr }, { data: books, error: booksErr }] = await Promise.all([
    supabase
      .from('borrow_requests')
      .select('id, ref_code, member_name, institution, book_id, issue_date, due_date, return_date, status')
      .order('id', { ascending: false })
      .range(0, 4999),
    supabase.from('books').select('id, title, available_copies').range(0, 4999),
  ]);

  if (borrowsErr || booksErr) {
    return NextResponse.json(
      { error: borrowsErr?.message || booksErr?.message || 'Failed to load borrowing requests.' },
      { status: 500 }
    );
  }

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
      issue_date: br.issue_date ? safeDateSlice(br.issue_date) : null,
      due_date: br.due_date ? safeDateSlice(br.due_date) : null,
      return_date: br.return_date ? safeDateSlice(br.return_date) : null,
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

  let requestedStatus = 0;
  if (body.status !== undefined && user.type <= 2) {
    const parsedStatus = parseStatusCode(body.status, [0, 1, 2, 3]);
    if (parsedStatus === null) {
      return NextResponse.json({ error: 'Invalid borrowing status code.' }, { status: 400 });
    }
    requestedStatus = parsedStatus;
  }

  if (!bookId || memberName.length < 2) {
    return NextResponse.json(
      { error: 'Valid borrower name and book selection are required.' },
      { status: 400 }
    );
  }

  const issueDate = cleanText(body.issue_date || new Date().toISOString().slice(0, 10), 10);
  const dueDate = cleanText(
    body.due_date || new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString().slice(0, 10),
    10
  );

  if (!isIsoDate(issueDate) || !isIsoDate(dueDate)) {
    return NextResponse.json(
      { error: 'Issue date and due date must be valid YYYY-MM-DD dates.' },
      { status: 400 }
    );
  }
  if (dueDate < issueDate) {
    return NextResponse.json(
      { error: 'Due date must be on or after the issue date.' },
      { status: 400 }
    );
  }

  const { data: book, error: bookFindErr } = await supabase
    .from('books')
    .select('id, available_copies')
    .eq('id', bookId)
    .maybeSingle();

  if (bookFindErr) {
    return NextResponse.json({ error: bookFindErr.message }, { status: 500 });
  }
  if (!book) return NextResponse.json({ error: 'Selected book not found.' }, { status: 404 });

  const currentAvail = Number(book.available_copies);
  let decremented = false;

  if (requestedStatus === 1 || requestedStatus === 3) {
    if (currentAvail <= 0) {
      return NextResponse.json({ error: 'No available copies left for this book.' }, { status: 409 });
    }
    const { data: decRows, error: decErr } = await supabase
      .from('books')
      .update({ available_copies: currentAvail - 1 })
      .eq('id', bookId)
      .eq('available_copies', currentAvail)
      .gte('available_copies', 1)
      .select('id');

    if (decErr) {
      return NextResponse.json({ error: decErr.message }, { status: 400 });
    }
    if (!decRows?.length) {
      return NextResponse.json(
        { error: 'Book availability changed concurrently. Please try again.' },
        { status: 409 }
      );
    }
    decremented = true;
  }

  const refCode = cleanText(body.ref_code, 30) || generateRefCode('LIB');

  const { data: inserted, error } = await supabase
    .from('borrow_requests')
    .insert({
      ref_code: refCode,
      member_name: memberName,
      institution,
      book_id: bookId,
      issue_date: issueDate,
      due_date: dueDate,
      return_date: requestedStatus === 2 ? issueDate : null,
      status: requestedStatus,
      created_by: user.auth_user_id ?? null,
    })
    .select('id')
    .single();

  if (error || !inserted) {
    if (decremented) {
      await supabase
        .from('books')
        .update({ available_copies: currentAvail })
        .eq('id', bookId);
    }
    const mapped = formatDbError(error, 'Failed to save borrow request.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  return NextResponse.json({ id: Number(inserted.id) }, { status: 201 });
}

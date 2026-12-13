import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { cleanText, isIsoDate, parseJsonBody, parsePositiveInt } from '@/lib/validation';

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(2);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const reqId = parsePositiveInt(id);
  if (!reqId) return NextResponse.json({ error: 'Invalid borrow request ID.' }, { status: 400 });

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const { data: existing } = await supabase
    .from('borrow_requests')
    .select('id, book_id, status, issue_date, due_date, member_name, institution')
    .eq('id', reqId)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: 'Borrow request not found.' }, { status: 404 });

  const oldStatus = Number(existing.status);
  const newStatus = body.status !== undefined ? Number(body.status) : oldStatus;
  if (![0, 1, 2, 3].includes(newStatus)) {
    return NextResponse.json({ error: 'Invalid borrowing status code.' }, { status: 400 });
  }

  const nextIssueDate =
    body.issue_date !== undefined ? cleanText(body.issue_date, 10) : String(existing.issue_date).slice(0, 10);
  const nextDueDate =
    body.due_date !== undefined ? cleanText(body.due_date, 10) : String(existing.due_date).slice(0, 10);

  if (nextIssueDate && !isIsoDate(nextIssueDate)) {
    return NextResponse.json({ error: 'Invalid issue date.' }, { status: 400 });
  }
  if (nextDueDate && !isIsoDate(nextDueDate)) {
    return NextResponse.json({ error: 'Invalid due date.' }, { status: 400 });
  }
  if (nextIssueDate && nextDueDate && nextDueDate < nextIssueDate) {
    return NextResponse.json({ error: 'Due date must be on or after the issue date.' }, { status: 400 });
  }

  const bookId = Number(existing.book_id);
  const wasOut = oldStatus === 1 || oldStatus === 3;
  const willBeOut = newStatus === 1 || newStatus === 3;

  if (!wasOut && willBeOut) {
    const { data: book } = await supabase
      .from('books')
      .select('available_copies')
      .eq('id', bookId)
      .maybeSingle();

    if (!book || Number(book.available_copies) <= 0) {
      return NextResponse.json({ error: 'No available copies left to issue.' }, { status: 409 });
    }
    await supabase
      .from('books')
      .update({ available_copies: Number(book.available_copies) - 1 })
      .eq('id', bookId);
  } else if (wasOut && !willBeOut) {
    const { data: book } = await supabase
      .from('books')
      .select('total_copies, available_copies')
      .eq('id', bookId)
      .maybeSingle();

    if (book) {
      await supabase
        .from('books')
        .update({
          available_copies: Math.min(Number(book.total_copies), Number(book.available_copies) + 1),
        })
        .eq('id', bookId);
    }
  }

  const returnDate =
    newStatus === 2
      ? cleanText(body.return_date || new Date().toISOString().slice(0, 10), 10)
      : body.return_date ? cleanText(body.return_date, 10) : null;

  const { error } = await supabase
    .from('borrow_requests')
    .update({
      member_name: body.member_name !== undefined ? cleanText(body.member_name, 100) : existing.member_name,
      institution: body.institution !== undefined ? cleanText(body.institution, 100) : existing.institution,
      issue_date: nextIssueDate,
      due_date: nextDueDate,
      return_date: returnDate,
      status: newStatus,
    })
    .eq('id', reqId);

  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const reqId = parsePositiveInt(id);
  if (!reqId) return NextResponse.json({ error: 'Invalid ID.' }, { status: 400 });

  const { data: existing } = await supabase
    .from('borrow_requests')
    .select('book_id, status')
    .eq('id', reqId)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: 'Borrow record not found.' }, { status: 404 });

  const st = Number(existing.status);
  if (st === 1 || st === 3) {
    const { data: book } = await supabase
      .from('books')
      .select('total_copies, available_copies')
      .eq('id', Number(existing.book_id))
      .maybeSingle();

    if (book) {
      await supabase
        .from('books')
        .update({
          available_copies: Math.min(Number(book.total_copies), Number(book.available_copies) + 1),
        })
        .eq('id', Number(existing.book_id));
    }
  }

  const { error } = await supabase.from('borrow_requests').delete().eq('id', reqId);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ ok: true });
}

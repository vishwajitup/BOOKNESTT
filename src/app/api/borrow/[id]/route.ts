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
  const reqId = parsePositiveInt(id);
  if (!reqId) return NextResponse.json({ error: 'Invalid borrow request ID.' }, { status: 400 });

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const { data: existing, error: fetchErr } = await supabase
    .from('borrow_requests')
    .select('id, book_id, status, issue_date, due_date, return_date, member_name, institution')
    .eq('id', reqId)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  if (!existing) return NextResponse.json({ error: 'Borrow request not found.' }, { status: 404 });

  const oldStatus = Number(existing.status);
  let newStatus = oldStatus;
  if (body.status !== undefined) {
    const parsedStatus = parseStatusCode(body.status, [0, 1, 2, 3]);
    if (parsedStatus === null) {
      return NextResponse.json({ error: 'Invalid borrowing status code.' }, { status: 400 });
    }
    newStatus = parsedStatus;
  }

  const nextMemberName =
    body.member_name !== undefined ? cleanText(body.member_name, 100) : String(existing.member_name);
  const nextInstitution =
    body.institution !== undefined
      ? cleanText(body.institution, 100)
      : String(existing.institution ?? 'Community Reader');

  if (nextMemberName.length < 2) {
    return NextResponse.json({ error: 'Borrower name must be at least 2 characters.' }, { status: 400 });
  }

  const existingIssue = safeDateSlice(existing.issue_date);
  const existingDue = safeDateSlice(existing.due_date);

  const nextIssueDate =
    body.issue_date !== undefined ? cleanText(body.issue_date, 10) : existingIssue || null;
  const nextDueDate =
    body.due_date !== undefined ? cleanText(body.due_date, 10) : existingDue || null;

  if (nextIssueDate !== null && !isIsoDate(nextIssueDate)) {
    return NextResponse.json({ error: 'Invalid issue date (YYYY-MM-DD).' }, { status: 400 });
  }
  if (nextDueDate !== null && !isIsoDate(nextDueDate)) {
    return NextResponse.json({ error: 'Invalid due date (YYYY-MM-DD).' }, { status: 400 });
  }
  if (nextIssueDate && nextDueDate && nextDueDate < nextIssueDate) {
    return NextResponse.json(
      { error: 'Due date must be on or after the issue date.' },
      { status: 400 }
    );
  }

  let returnDate: string | null = null;
  if (newStatus === 2) {
    returnDate = cleanText(
      body.return_date || existing.return_date || new Date().toISOString().slice(0, 10),
      10
    );
    if (!isIsoDate(returnDate)) {
      return NextResponse.json({ error: 'Invalid return date (YYYY-MM-DD).' }, { status: 400 });
    }
  } else if (body.return_date) {
    const cleaned = cleanText(body.return_date, 10);
    if (!isIsoDate(cleaned)) {
      return NextResponse.json({ error: 'Invalid return date (YYYY-MM-DD).' }, { status: 400 });
    }
    returnDate = cleaned;
  }

  const bookId = Number(existing.book_id);
  const wasOut = oldStatus === 1 || oldStatus === 3;
  const willBeOut = newStatus === 1 || newStatus === 3;

  let prevBookAvail: number | null = null;

  if (!wasOut && willBeOut) {
    const { data: book } = await supabase
      .from('books')
      .select('available_copies')
      .eq('id', bookId)
      .maybeSingle();

    const avail = Number(book?.available_copies ?? 0);
    if (!book || avail <= 0) {
      return NextResponse.json({ error: 'No available copies left to issue.' }, { status: 409 });
    }

    const { data: updatedRows, error: stockErr } = await supabase
      .from('books')
      .update({ available_copies: avail - 1 })
      .eq('id', bookId)
      .eq('available_copies', avail)
      .gte('available_copies', 1)
      .select('id');

    if (stockErr) return NextResponse.json({ error: stockErr.message }, { status: 400 });
    if (!updatedRows?.length) {
      return NextResponse.json(
        { error: 'Book availability changed concurrently. Please retry.' },
        { status: 409 }
      );
    }
    prevBookAvail = avail;
  } else if (wasOut && !willBeOut) {
    const { data: book } = await supabase
      .from('books')
      .select('total_copies, available_copies')
      .eq('id', bookId)
      .maybeSingle();

    if (book) {
      const avail = Number(book.available_copies);
      const nextAvail = Math.min(Number(book.total_copies), avail + 1);
      const { error: stockErr } = await supabase
        .from('books')
        .update({ available_copies: nextAvail })
        .eq('id', bookId);

      if (stockErr) return NextResponse.json({ error: stockErr.message }, { status: 400 });
      prevBookAvail = avail;
    }
  }

  const { error } = await supabase
    .from('borrow_requests')
    .update({
      member_name: nextMemberName,
      institution: nextInstitution || 'Community Reader',
      issue_date: nextIssueDate,
      due_date: nextDueDate,
      return_date: returnDate,
      status: newStatus,
    })
    .eq('id', reqId);

  if (error) {
    // Roll back stock change if the borrow record update failed.
    if (prevBookAvail !== null) {
      await supabase
        .from('books')
        .update({ available_copies: prevBookAvail })
        .eq('id', bookId);
    }
    const mapped = formatDbError(error, 'Failed to update borrow request.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const reqId = parsePositiveInt(id);
  if (!reqId) return NextResponse.json({ error: 'Invalid ID.' }, { status: 400 });

  // Delete atomically first so concurrent deletes cannot double-restore stock.
  const { data: deletedRows, error } = await supabase
    .from('borrow_requests')
    .delete()
    .eq('id', reqId)
    .select('id, book_id, status');

  if (error) {
    const mapped = formatDbError(error, 'Failed to delete borrow record.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
  const existing = deletedRows?.[0];
  if (!existing) return NextResponse.json({ error: 'Borrow record not found.' }, { status: 404 });

  const st = Number(existing.status);
  if (st === 1 || st === 3) {
    const bookId = Number(existing.book_id);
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

  return NextResponse.json({ ok: true });
}

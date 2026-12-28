import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { BOOK_CATEGORIES, BOOK_CONDITIONS } from '@/lib/db';
import { cleanText, formatDbError, parseJsonBody, parsePositiveInt } from '@/lib/validation';

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(2);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const bookId = parsePositiveInt(id);
  if (!bookId) {
    return NextResponse.json({ error: 'Invalid book ID.' }, { status: 400 });
  }

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const { data: existing, error: fetchErr } = await supabase
    .from('books')
    .select('id, isbn, title, author, category, book_condition')
    .eq('id', bookId)
    .maybeSingle();

  if (fetchErr) {
    return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  }
  if (!existing) {
    return NextResponse.json({ error: 'Book not found.' }, { status: 404 });
  }

  const title = body.title !== undefined ? cleanText(body.title, 150) : String(existing.title);
  const author = body.author !== undefined ? cleanText(body.author, 100) : String(existing.author);
  const isbn = body.isbn !== undefined ? cleanText(body.isbn, 20) : String(existing.isbn ?? '');
  const category =
    body.category !== undefined ? cleanText(body.category, 50) : String(existing.category);
  const condition =
    body.book_condition !== undefined
      ? cleanText(body.book_condition, 20)
      : String(existing.book_condition ?? 'Good');

  if (title.length < 2 || author.length < 2) {
    return NextResponse.json(
      { error: 'Book title and author must each be at least 2 characters.' },
      { status: 400 }
    );
  }
  if (!(BOOK_CATEGORIES as readonly string[]).includes(category)) {
    return NextResponse.json({ error: 'Please choose a valid library category.' }, { status: 400 });
  }
  if (!(BOOK_CONDITIONS as readonly string[]).includes(condition)) {
    return NextResponse.json({ error: 'Please choose a valid book condition.' }, { status: 400 });
  }

  const { error } = await supabase
    .from('books')
    .update({ title, author, isbn, category, book_condition: condition })
    .eq('id', bookId);

  if (error) {
    const mapped = formatDbError(error, 'Failed to update book metadata.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  return NextResponse.json({ ok: true });
}

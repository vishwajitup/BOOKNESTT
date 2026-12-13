import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';

export async function GET() {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const [{ data: books, error }, { data: donors }] = await Promise.all([
    supabase
      .from('books')
      .select(
        'id, isbn, title, author, category, book_condition, total_copies, available_copies, donor_id, date_added'
      )
      .order('id', { ascending: false }),
    supabase.from('donors').select('id, name'),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const donorMap = new Map<number, string>();
  for (const d of donors ?? []) {
    donorMap.set(Number(d.id), String(d.name));
  }

  const formatted = (books ?? []).map((b) => ({
    id: Number(b.id),
    isbn: b.isbn ?? '',
    title: b.title,
    author: b.author,
    category: b.category,
    book_condition: b.book_condition,
    total_copies: Number(b.total_copies),
    available_copies: Number(b.available_copies),
    donor_id: b.donor_id ? Number(b.donor_id) : null,
    donor_name: b.donor_id ? (donorMap.get(Number(b.donor_id)) ?? 'Library Collection') : 'Library Collection',
    date_added: String(b.date_added ?? '').slice(0, 10),
  }));

  return NextResponse.json({ books: formatted });
}

import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { BOOK_CATEGORIES } from '@/lib/db';
import {
  BOOK_CONDITIONS,
  cleanText,
  isIsoDate,
  parseJsonBody,
  parsePositiveInt,
  parseQuantity,
} from '@/lib/validation';

export async function GET() {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const [{ data: donations, error }, { data: donors }, { data: books }] = await Promise.all([
    supabase
      .from('donations')
      .select('id, donor_id, book_id, quantity, donation_date, remarks')
      .order('id', { ascending: false }),
    supabase.from('donors').select('id, name'),
    supabase.from('books').select('id, title, author, isbn, category, book_condition'),
  ]);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const donorMap = new Map((donors ?? []).map((d) => [Number(d.id), d.name]));
  const bookMap = new Map((books ?? []).map((b) => [Number(b.id), b]));

  const formatted = (donations ?? []).map((dn) => {
    const book = bookMap.get(Number(dn.book_id));
    return {
      id: Number(dn.id),
      donor_id: Number(dn.donor_id),
      donor_name: donorMap.get(Number(dn.donor_id)) ?? 'Unknown Donor',
      book_id: Number(dn.book_id),
      book_title: book?.title ?? 'Unknown Book',
      book_author: book?.author ?? '',
      isbn: book?.isbn ?? '',
      category: book?.category ?? '',
      book_condition: book?.book_condition ?? 'Good',
      quantity: Number(dn.quantity),
      donation_date: String(dn.donation_date ?? '').slice(0, 10),
      remarks: dn.remarks ?? '',
    };
  });

  return NextResponse.json({ donations: formatted });
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase, user } = auth;

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const donorId = parsePositiveInt(body.donor_id);
  const quantity = parseQuantity(body.quantity ?? 1, 1, 500);
  const donationDate = cleanText(body.donation_date || new Date().toISOString().slice(0, 10), 10);
  const remarks = cleanText(body.remarks, 150);

  if (!donorId) {
    return NextResponse.json({ error: 'Please select a registered donor.' }, { status: 400 });
  }
  if (!quantity) {
    return NextResponse.json({ error: 'Donation quantity must be between 1 and 500 copies.' }, { status: 400 });
  }
  if (!isIsoDate(donationDate)) {
    return NextResponse.json({ error: 'Please provide a valid donation date (YYYY-MM-DD).' }, { status: 400 });
  }

  const { data: donorRow } = await supabase
    .from('donors')
    .select('id')
    .eq('id', donorId)
    .maybeSingle();

  if (!donorRow) {
    return NextResponse.json({ error: 'Selected donor does not exist.' }, { status: 404 });
  }

  let bookId = Number(body.book_id || 0);

  if (!bookId) {
    const title = cleanText(body.title, 150);
    const author = cleanText(body.author, 100);
    const isbn = cleanText(body.isbn, 20);
    const category = cleanText(body.category, 50);
    const condition = cleanText(body.book_condition || 'Good', 20);

    if (title.length < 2 || author.length < 2 || !category) {
      return NextResponse.json(
        { error: 'Book title, author, and category are required when adding a new book.' },
        { status: 400 }
      );
    }
    if (!(BOOK_CATEGORIES as readonly string[]).includes(category)) {
      return NextResponse.json({ error: 'Please choose a valid library category.' }, { status: 400 });
    }
    if (!(BOOK_CONDITIONS as readonly string[]).includes(condition)) {
      return NextResponse.json({ error: 'Please choose a valid book condition.' }, { status: 400 });
    }

    const { data: insertedBook, error: bookErr } = await supabase
      .from('books')
      .insert({
        isbn,
        title,
        author,
        category,
        book_condition: condition,
        total_copies: quantity,
        available_copies: quantity,
        donor_id: donorId,
        date_added: donationDate,
      })
      .select('id')
      .single();

    if (bookErr || !insertedBook) {
      return NextResponse.json({ error: bookErr?.message || 'Failed to add book.' }, { status: 400 });
    }
    bookId = Number(insertedBook.id);
  } else {
    const { data: existingBook, error: findErr } = await supabase
      .from('books')
      .select('total_copies, available_copies')
      .eq('id', bookId)
      .maybeSingle();

    if (findErr || !existingBook) {
      return NextResponse.json({ error: 'Selected book not found.' }, { status: 404 });
    }

    const { error: stockErr } = await supabase
      .from('books')
      .update({
        total_copies: Number(existingBook.total_copies) + quantity,
        available_copies: Number(existingBook.available_copies) + quantity,
      })
      .eq('id', bookId);

    if (stockErr) {
      return NextResponse.json({ error: stockErr.message }, { status: 400 });
    }
  }

  const { data: insertedDonation, error: donErr } = await supabase
    .from('donations')
    .insert({
      donor_id: donorId,
      book_id: bookId,
      quantity,
      donation_date: donationDate,
      remarks,
      created_by: user.auth_user_id ?? null,
    })
    .select('id')
    .single();

  if (donErr || !insertedDonation) {
    return NextResponse.json(
      { error: donErr?.message || 'Failed to save donation record.' },
      { status: 400 }
    );
  }

  return NextResponse.json({ id: Number(insertedDonation.id), book_id: bookId }, { status: 201 });
}

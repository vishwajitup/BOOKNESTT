import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { BOOK_CATEGORIES, BOOK_CONDITIONS } from '@/lib/db';
import {
  cleanText,
  formatDbError,
  isIsoDate,
  parseJsonBody,
  parsePositiveInt,
  parseQuantity,
  safeDateSlice,
} from '@/lib/validation';

export async function GET() {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const [
    { data: donations, error: donationsErr },
    { data: donors, error: donorsErr },
    { data: books, error: booksErr },
  ] = await Promise.all([
    supabase
      .from('donations')
      .select('id, donor_id, book_id, quantity, donation_date, remarks')
      .order('id', { ascending: false })
      .range(0, 4999),
    supabase.from('donors').select('id, name').range(0, 4999),
    supabase.from('books').select('id, title, author, isbn, category, book_condition').range(0, 4999),
  ]);

  if (donationsErr || donorsErr || booksErr) {
    return NextResponse.json(
      {
        error:
          donationsErr?.message ||
          donorsErr?.message ||
          booksErr?.message ||
          'Failed to load donations.',
      },
      { status: 500 }
    );
  }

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
      donation_date: safeDateSlice(dn.donation_date),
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
    return NextResponse.json(
      { error: 'Donation quantity must be between 1 and 500 copies.' },
      { status: 400 }
    );
  }
  if (!isIsoDate(donationDate)) {
    return NextResponse.json(
      { error: 'Please provide a valid donation date (YYYY-MM-DD).' },
      { status: 400 }
    );
  }

  const { data: donorRow, error: donorFindErr } = await supabase
    .from('donors')
    .select('id')
    .eq('id', donorId)
    .maybeSingle();

  if (donorFindErr) {
    return NextResponse.json({ error: donorFindErr.message }, { status: 500 });
  }
  if (!donorRow) {
    return NextResponse.json({ error: 'Selected donor does not exist.' }, { status: 404 });
  }

  const hasBookIdField =
    body.book_id !== undefined &&
    body.book_id !== null &&
    String(body.book_id).trim() !== '' &&
    Number(body.book_id) !== 0;

  let bookId = 0;
  let createdNewBook = false;
  let prevStock: { total: number; available: number } | null = null;

  if (hasBookIdField) {
    const parsedBookId = parsePositiveInt(body.book_id);
    if (!parsedBookId) {
      return NextResponse.json({ error: 'Invalid existing book selection.' }, { status: 400 });
    }
    bookId = parsedBookId;

    const { data: existingBook, error: findErr } = await supabase
      .from('books')
      .select('total_copies, available_copies')
      .eq('id', bookId)
      .maybeSingle();

    if (findErr) {
      return NextResponse.json({ error: findErr.message }, { status: 500 });
    }
    if (!existingBook) {
      return NextResponse.json({ error: 'Selected book not found.' }, { status: 404 });
    }

    const currTotal = Number(existingBook.total_copies);
    const currAvail = Number(existingBook.available_copies);
    prevStock = { total: currTotal, available: currAvail };

    const { data: updatedRows, error: stockErr } = await supabase
      .from('books')
      .update({
        total_copies: currTotal + quantity,
        available_copies: currAvail + quantity,
      })
      .eq('id', bookId)
      .eq('total_copies', currTotal)
      .eq('available_copies', currAvail)
      .select('id');

    if (stockErr) {
      return NextResponse.json({ error: stockErr.message }, { status: 400 });
    }
    if (!updatedRows?.length) {
      return NextResponse.json(
        { error: 'Book inventory changed concurrently. Please try again.' },
        { status: 409 }
      );
    }
  } else {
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
      const mapped = formatDbError(bookErr, 'Failed to add book.');
      return NextResponse.json({ error: mapped.message }, { status: mapped.status });
    }
    bookId = Number(insertedBook.id);
    createdNewBook = true;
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
    // Roll back book creation or stock increment so inventory stays consistent.
    if (createdNewBook) {
      await supabase.from('books').delete().eq('id', bookId);
    } else if (prevStock) {
      await supabase
        .from('books')
        .update({
          total_copies: prevStock.total,
          available_copies: prevStock.available,
        })
        .eq('id', bookId);
    }
    const mapped = formatDbError(donErr, 'Failed to save donation record.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  return NextResponse.json({ id: Number(insertedDonation.id), book_id: bookId }, { status: 201 });
}

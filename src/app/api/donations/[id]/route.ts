import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  BOOK_CONDITIONS,
  cleanText,
  isIsoDate,
  parseJsonBody,
  parsePositiveInt,
  parseQuantity,
} from '@/lib/validation';

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(2);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const donationId = parsePositiveInt(id);
  if (!donationId) return NextResponse.json({ error: 'Invalid donation ID.' }, { status: 400 });

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const { data: existing } = await supabase
    .from('donations')
    .select('id, donor_id, book_id, quantity, donation_date, remarks')
    .eq('id', donationId)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: 'Donation not found.' }, { status: 404 });

  const donorId = body.donor_id !== undefined ? parsePositiveInt(body.donor_id) : Number(existing.donor_id);
  const newQty = body.quantity !== undefined ? parseQuantity(body.quantity, 1, 500) : Number(existing.quantity);
  const donationDate =
    body.donation_date !== undefined ? cleanText(body.donation_date, 10) : String(existing.donation_date).slice(0, 10);

  if (!donorId || !newQty) {
    return NextResponse.json({ error: 'Valid donor and quantity (1-500) are required.' }, { status: 400 });
  }
  if (!isIsoDate(donationDate)) {
    return NextResponse.json({ error: 'Invalid donation date format (YYYY-MM-DD).' }, { status: 400 });
  }
  if (body.book_condition !== undefined) {
    const cond = cleanText(body.book_condition, 20);
    if (!(BOOK_CONDITIONS as readonly string[]).includes(cond)) {
      return NextResponse.json({ error: 'Invalid book condition.' }, { status: 400 });
    }
  }

  const delta = newQty - Number(existing.quantity);
  const { data: book } = await supabase
    .from('books')
    .select('total_copies, available_copies')
    .eq('id', Number(existing.book_id))
    .maybeSingle();

  if (book && Number(book.available_copies) + delta < 0) {
    return NextResponse.json(
      { error: 'Cannot reduce donated quantity below copies currently issued out to borrowers.' },
      { status: 409 }
    );
  }

  const { error: updErr } = await supabase
    .from('donations')
    .update({
      donor_id: donorId,
      quantity: newQty,
      donation_date: donationDate,
      remarks: cleanText(body.remarks ?? existing.remarks, 150),
    })
    .eq('id', donationId);

  if (updErr) return NextResponse.json({ error: updErr.message }, { status: 400 });

  if (book && (body.book_condition || delta !== 0)) {
    await supabase
      .from('books')
      .update({
        ...(body.book_condition ? { book_condition: cleanText(body.book_condition, 20) } : {}),
        total_copies: Math.max(0, Number(book.total_copies) + delta),
        available_copies: Math.max(0, Number(book.available_copies) + delta),
      })
      .eq('id', Number(existing.book_id));
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireApiAuth(1);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const { id } = await context.params;
  const donationId = parsePositiveInt(id);
  if (!donationId) return NextResponse.json({ error: 'Invalid donation ID.' }, { status: 400 });

  const { data: existing } = await supabase
    .from('donations')
    .select('book_id, quantity')
    .eq('id', donationId)
    .maybeSingle();

  if (!existing) return NextResponse.json({ error: 'Donation not found.' }, { status: 404 });

  const qty = Number(existing.quantity);
  const bookId = Number(existing.book_id);
  const { data: book } = await supabase
    .from('books')
    .select('total_copies, available_copies')
    .eq('id', bookId)
    .maybeSingle();

  if (book && Number(book.available_copies) - qty < 0) {
    return NextResponse.json(
      { error: 'Cannot delete donation while copies from this stock batch are currently borrowed out.' },
      { status: 409 }
    );
  }

  const { error: delErr } = await supabase.from('donations').delete().eq('id', donationId);
  if (delErr) return NextResponse.json({ error: delErr.message }, { status: 400 });

  if (book) {
    await supabase
      .from('books')
      .update({
        total_copies: Math.max(0, Number(book.total_copies) - qty),
        available_copies: Math.max(0, Number(book.available_copies) - qty),
      })
      .eq('id', bookId);
  }

  return NextResponse.json({ ok: true });
}

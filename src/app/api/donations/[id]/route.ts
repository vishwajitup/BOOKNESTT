import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import { BOOK_CONDITIONS } from '@/lib/db';
import {
  cleanText,
  formatDbError,
  isIsoDate,
  parseJsonBody,
  parsePositiveInt,
  parseQuantity,
  safeDateSlice,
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

  const { data: existing, error: fetchErr } = await supabase
    .from('donations')
    .select('id, donor_id, book_id, quantity, donation_date, remarks')
    .eq('id', donationId)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
  if (!existing) return NextResponse.json({ error: 'Donation not found.' }, { status: 404 });

  const donorId =
    body.donor_id !== undefined ? parsePositiveInt(body.donor_id) : Number(existing.donor_id);
  const newQty =
    body.quantity !== undefined ? parseQuantity(body.quantity, 1, 500) : Number(existing.quantity);
  const fallbackDate = safeDateSlice(existing.donation_date, new Date().toISOString().slice(0, 10));
  const donationDate =
    body.donation_date !== undefined ? cleanText(body.donation_date, 10) : fallbackDate;

  if (!donorId || !newQty) {
    return NextResponse.json(
      { error: 'Valid donor and quantity (1-500) are required.' },
      { status: 400 }
    );
  }
  if (!isIsoDate(donationDate)) {
    return NextResponse.json(
      { error: 'Invalid donation date format (YYYY-MM-DD).' },
      { status: 400 }
    );
  }

  let nextCondition: string | undefined;
  if (body.book_condition !== undefined) {
    const cond = cleanText(body.book_condition, 20);
    if (!(BOOK_CONDITIONS as readonly string[]).includes(cond)) {
      return NextResponse.json({ error: 'Invalid book condition.' }, { status: 400 });
    }
    nextCondition = cond;
  }

  if (donorId !== Number(existing.donor_id)) {
    const { data: donorRow } = await supabase
      .from('donors')
      .select('id')
      .eq('id', donorId)
      .maybeSingle();
    if (!donorRow) {
      return NextResponse.json({ error: 'Selected donor does not exist.' }, { status: 404 });
    }
  }

  const delta = newQty - Number(existing.quantity);
  const bookId = Number(existing.book_id);
  const { data: book, error: bookFetchErr } = await supabase
    .from('books')
    .select('total_copies, available_copies, book_condition')
    .eq('id', bookId)
    .maybeSingle();

  if (bookFetchErr) return NextResponse.json({ error: bookFetchErr.message }, { status: 500 });

  if (book && (Number(book.available_copies) + delta < 0 || Number(book.total_copies) + delta < 0)) {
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
      remarks: cleanText(body.remarks !== undefined ? body.remarks : existing.remarks, 150),
    })
    .eq('id', donationId);

  if (updErr) {
    const mapped = formatDbError(updErr, 'Failed to update donation.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }

  if (book && (nextCondition || delta !== 0)) {
    const { error: bookUpdErr } = await supabase
      .from('books')
      .update({
        ...(nextCondition ? { book_condition: nextCondition } : {}),
        total_copies: Math.max(0, Number(book.total_copies) + delta),
        available_copies: Math.max(0, Number(book.available_copies) + delta),
      })
      .eq('id', bookId);

    if (bookUpdErr) {
      // Roll back donation row if stock update failed.
      await supabase
        .from('donations')
        .update({
          donor_id: Number(existing.donor_id),
          quantity: Number(existing.quantity),
          donation_date: existing.donation_date,
          remarks: existing.remarks ?? '',
        })
        .eq('id', donationId);

      const mapped = formatDbError(bookUpdErr, 'Failed to synchronize book stock.');
      return NextResponse.json({ error: mapped.message }, { status: mapped.status });
    }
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

  const { data: existing, error: fetchErr } = await supabase
    .from('donations')
    .select('id, book_id, quantity')
    .eq('id', donationId)
    .maybeSingle();

  if (fetchErr) return NextResponse.json({ error: fetchErr.message }, { status: 500 });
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

  const { data: deletedRows, error: delErr } = await supabase
    .from('donations')
    .delete()
    .eq('id', donationId)
    .select('id');

  if (delErr) {
    const mapped = formatDbError(delErr, 'Failed to delete donation.');
    return NextResponse.json({ error: mapped.message }, { status: mapped.status });
  }
  if (!deletedRows?.length) {
    return NextResponse.json({ error: 'Donation not found.' }, { status: 404 });
  }

  if (book) {
    const { error: stockErr } = await supabase
      .from('books')
      .update({
        total_copies: Math.max(0, Number(book.total_copies) - qty),
        available_copies: Math.max(0, Number(book.available_copies) - qty),
      })
      .eq('id', bookId);

    if (stockErr) {
      return NextResponse.json({ error: stockErr.message }, { status: 400 });
    }
  }

  return NextResponse.json({ ok: true });
}

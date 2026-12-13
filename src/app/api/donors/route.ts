import { NextResponse } from 'next/server';
import { requireApiAuth } from '@/lib/auth';
import {
  cleanText,
  DONOR_TYPES,
  isValidEmail,
  isValidPhone,
  parseJsonBody,
} from '@/lib/validation';

export async function GET() {
  const auth = await requireApiAuth(5);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const [{ data: donors, error }, { data: donations }] = await Promise.all([
    supabase
      .from('donors')
      .select('id, donor_type, name, address, contact, email, date_created')
      .order('id', { ascending: false }),
    supabase.from('donations').select('donor_id, donation_date'),
  ]);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const lastDonationMap = new Map<number, string>();
  for (const dn of donations ?? []) {
    const id = Number(dn.donor_id);
    const dt = String(dn.donation_date ?? '').slice(0, 10);
    const prev = lastDonationMap.get(id);
    if (!prev || dt > prev) {
      lastDonationMap.set(id, dt);
    }
  }

  const formatted = (donors ?? []).map((d) => ({
    id: Number(d.id),
    donor_type: d.donor_type,
    name: d.name,
    address: d.address,
    contact: d.contact,
    email: d.email,
    date_created: String(d.date_created ?? '').slice(0, 10),
    previous_donation: lastDonationMap.get(Number(d.id)) ?? null,
  }));

  return NextResponse.json({ donors: formatted });
}

export async function POST(req: Request) {
  const auth = await requireApiAuth(2);
  if ('errorResponse' in auth) return auth.errorResponse;
  const { supabase } = auth;

  const parsed = await parseJsonBody(req);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const donorType = cleanText(body.donor_type, 30);
  const name = cleanText(body.name, 100);
  const address = cleanText(body.address, 150);
  const contact = cleanText(body.contact, 20);
  const email = cleanText(body.email, 100).toLowerCase();

  if (!DONOR_TYPES.includes(donorType as (typeof DONOR_TYPES)[number])) {
    return NextResponse.json({ error: 'Please select a valid donor type.' }, { status: 400 });
  }
  if (name.length < 2 || address.length < 2) {
    return NextResponse.json({ error: 'Donor name and address are required.' }, { status: 400 });
  }
  if (!isValidPhone(contact)) {
    return NextResponse.json({ error: 'Please enter a valid contact phone number (7-15 digits).' }, { status: 400 });
  }
  if (!isValidEmail(email)) {
    return NextResponse.json({ error: 'Please enter a valid donor email address.' }, { status: 400 });
  }

  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await supabase
    .from('donors')
    .insert({
      donor_type: donorType,
      name,
      address,
      contact,
      email,
      date_created: today,
    })
    .select('id, donor_type, name, address, contact, email, date_created')
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json(
    {
      donor: {
        ...data,
        id: Number(data.id),
        date_created: String(data.date_created ?? today).slice(0, 10),
      },
    },
    { status: 201 }
  );
}

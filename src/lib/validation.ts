import { NextResponse } from 'next/server';

export const DONOR_TYPES = ['Individual', 'School / College', 'Community Member'] as const;
export const BOOK_CONDITIONS = ['New', 'Good', 'Fair', 'Gently Used'] as const;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^[+\d][\d\s()-]{6,18}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export async function parseJsonBody<T = Record<string, unknown>>(req: Request): Promise<
  | { ok: true; data: T }
  | { ok: false; response: NextResponse }
> {
  try {
    const data = (await req.json()) as T;
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return {
        ok: false,
        response: NextResponse.json({ error: 'Request payload must be a JSON object.' }, { status: 400 }),
      };
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 }),
    };
  }
}

export function cleanText(value: unknown, maxLen = 150): string {
  return String(value ?? '').trim().slice(0, maxLen);
}

export function isValidEmail(email: string): boolean {
  return typeof email === 'string' && email.length <= 120 && EMAIL_REGEX.test(email);
}

export function isValidPhone(phone: string): boolean {
  if (typeof phone !== 'string') return false;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15 && PHONE_REGEX.test(phone);
}

export function isIsoDate(value: string): boolean {
  if (typeof value !== 'string' || !ISO_DATE_REGEX.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function toFiniteInteger(value: unknown): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  const n = Number(value);
  return Number.isInteger(n) ? n : null;
}

export function parsePositiveInt(value: unknown): number | null {
  const n = toFiniteInteger(value);
  return n !== null && n > 0 ? n : null;
}

export function parseQuantity(value: unknown, min = 1, max = 500): number | null {
  const n = toFiniteInteger(value);
  return n !== null && n >= min && n <= max ? n : null;
}

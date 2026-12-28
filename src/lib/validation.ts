import { NextResponse } from 'next/server';
import { BOOK_CONDITIONS, DONOR_TYPES } from '@/lib/db';

export { BOOK_CONDITIONS, DONOR_TYPES };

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

export function sanitizeUsername(value: unknown, maxLen = 50): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '.')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, maxLen);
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

/** Safely extracts a YYYY-MM-DD slice from nullable DB date values without turning null into "null". */
export function safeDateSlice(value: unknown, fallback = ''): string {
  if (value === null || value === undefined) return fallback;
  const sliced = String(value).trim().slice(0, 10);
  return sliced || fallback;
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

export function parseStatusCode<T extends number>(value: unknown, allowed: readonly T[]): T | null {
  const n = toFiniteInteger(value);
  if (n === null) return null;
  return (allowed as readonly number[]).includes(n) ? (n as T) : null;
}

/** Generates a short collision-resistant reference code (e.g., LIB-2026-4K9A2F). */
export function generateRefCode(prefix: string): string {
  const year = new Date().getUTCFullYear();
  const timePart = Date.now().toString(36).slice(-3).toUpperCase();
  const randPart = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `${prefix}-${year}-${timePart}${randPart}`.slice(0, 30);
}

/** Maps common PostgreSQL/PostgREST errors to clean HTTP status codes and user-friendly messages. */
export function formatDbError(
  error: { code?: string; message?: string } | null | undefined,
  fallback: string
): { status: number; message: string } {
  const code = error?.code ?? '';
  if (code === '23505') {
    return { status: 409, message: 'A record with this unique identifier already exists.' };
  }
  if (code === '23503') {
    return {
      status: 409,
      message: 'This record is linked to other library records and cannot be modified or removed.',
    };
  }
  if (code === '23514') {
    return { status: 400, message: 'One or more values violate database constraints.' };
  }
  if (code === '42501') {
    return { status: 403, message: 'Permission denied by database security policy.' };
  }
  return { status: 400, message: error?.message || fallback };
}

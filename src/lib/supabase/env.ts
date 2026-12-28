export interface SupabasePublicEnv {
  url: string;
  anonKey: string;
}

export type SupabaseEnvDiagnosis =
  | { ok: true; env: SupabasePublicEnv }
  | { ok: false; reason: 'missing' | 'invalid_url'; missing: string[]; detail?: string };

function stripQuotes(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

function normalizeHttpUrl(raw: string): string | null {
  const cleaned = stripQuotes(raw).replace(/\/+$/, '');
  if (!cleaned) return null;
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return cleaned;
  } catch {
    return null;
  }
}

/**
 * Validates and diagnoses Supabase environment variables, supporting both
 * `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and Vercel's `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
 */
export function diagnoseSupabasePublicEnv(): SupabaseEnvDiagnosis {
  const rawUrl = stripQuotes(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '');
  const rawKey = stripQuotes(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      ''
  );

  const missing: string[] = [];
  if (!rawUrl) missing.push('NEXT_PUBLIC_SUPABASE_URL');
  if (!rawKey) {
    missing.push('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or NEXT_PUBLIC_SUPABASE_ANON_KEY)');
  }

  if (missing.length > 0) {
    return { ok: false, reason: 'missing', missing };
  }

  const validUrl = normalizeHttpUrl(rawUrl);
  if (!validUrl) {
    return {
      ok: false,
      reason: 'invalid_url',
      missing: [],
      detail: 'NEXT_PUBLIC_SUPABASE_URL must be a valid https://... Supabase project URL.',
    };
  }

  return { ok: true, env: { url: validUrl, anonKey: rawKey } };
}

export function getSupabasePublicEnv(): SupabasePublicEnv | null {
  const diag = diagnoseSupabasePublicEnv();
  return diag.ok ? diag.env : null;
}

export function getMissingPublicEnvVars(): string[] {
  const diag = diagnoseSupabasePublicEnv();
  return diag.ok ? [] : diag.missing;
}

export function getSupabaseServiceKey(): string | null {
  const key = stripQuotes(
    process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  );
  return key || null;
}

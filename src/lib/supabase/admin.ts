import { createClient as createSupabaseClient, type SupabaseClient } from '@supabase/supabase-js';

function getSupabaseUrl(): string {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL environment variable.');
  }
  return url;
}

/**
 * Creates a privileged Supabase client using the secret service key.
 * Never expose this client or SUPABASE_SECRET_KEY to browser bundles.
 */
export function createAdminClient(): SupabaseClient {
  const url = getSupabaseUrl();
  const secretKey = process.env.SUPABASE_SECRET_KEY;

  if (!secretKey) {
    throw new Error('Missing SUPABASE_SECRET_KEY environment variable.');
  }

  return createSupabaseClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

/**
 * Creates a stateless anon/publishable client that does not persist or mutate
 * the current caller's cookie session (e.g. for bearer JWT verification or user signup).
 */
export function createStatelessClient(): SupabaseClient {
  const url = getSupabaseUrl();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!publishableKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY environment variable.');
  }

  return createSupabaseClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

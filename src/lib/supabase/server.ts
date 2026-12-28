import { createServerClient } from '@supabase/ssr';
import { createClient as createSupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getSupabasePublicEnv, getSupabaseServiceKey } from './env';

export async function createClient() {
  const env = getSupabasePublicEnv();
  if (!env) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY.'
    );
  }

  const cookieStore = await cookies();

  return createServerClient(env.url, env.anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Ignored when called inside a Server Component; Proxy persists refreshed cookies.
        }
      },
    },
  });
}

/**
 * Stateless client without cookie persistence, used for server-side registration
 * or admin user provisioning so existing session cookies are not overwritten.
 */
export function createStatelessClient() {
  const env = getSupabasePublicEnv();
  if (!env) {
    throw new Error(
      'Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY.'
    );
  }

  return createSupabaseClient(env.url, env.anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

/**
 * Optional server-only Admin Auth client when SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY
 * is configured, allowing unlimited account provisioning via auth.admin.createUser().
 */
export function createAdminClient() {
  const env = getSupabasePublicEnv();
  const secretKey = getSupabaseServiceKey();
  if (!env || !secretKey) return null;

  return createSupabaseClient(env.url, secretKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

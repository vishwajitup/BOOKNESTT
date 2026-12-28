import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { diagnoseSupabasePublicEnv, getSupabaseServiceKey } from '@/lib/supabase/env';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
};

export async function GET() {
  const diag = diagnoseSupabasePublicEnv();

  if (!diag.ok) {
    return NextResponse.json(
      {
        ok: false,
        status: 'misconfigured',
        reason: diag.reason,
        missing: diag.missing,
        detail: diag.detail,
        service: 'BookNest API',
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.getClaims();
    if (error) {
      const msg = error.message.toLowerCase();
      const isExpectedUnauthenticated =
        msg.includes('missing') ||
        msg.includes('jwt') ||
        msg.includes('expired') ||
        msg.includes('invalid token');

      if (!isExpectedUnauthenticated) {
        return NextResponse.json(
          { ok: false, status: 'degraded', error: error.message },
          { status: 503, headers: NO_STORE_HEADERS }
        );
      }
    }

    return NextResponse.json(
      {
        ok: true,
        status: 'healthy',
        service: 'BookNest API',
        backend: 'Supabase Auth & Postgres',
        adminKeyConfigured: Boolean(getSupabaseServiceKey()),
        timestamp: new Date().toISOString(),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch {
    return NextResponse.json(
      { ok: false, status: 'unreachable', service: 'BookNest API' },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}

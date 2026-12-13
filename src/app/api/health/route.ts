import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function GET() {
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  );

  if (!configured) {
    return NextResponse.json(
      { ok: false, status: 'misconfigured', service: 'BookNest API' },
      { status: 503 }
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
          { status: 503 }
        );
      }
    }

    return NextResponse.json({
      ok: true,
      status: 'healthy',
      service: 'BookNest API',
      backend: 'Supabase Auth & Postgres',
      timestamp: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json(
      { ok: false, status: 'unreachable', service: 'BookNest API' },
      { status: 503 }
    );
  }
}

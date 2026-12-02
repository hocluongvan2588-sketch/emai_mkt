import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';

function verifyCronSecret(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const querySecret = req.nextUrl.searchParams.get('secret');
  const authHeader = req.headers.get('authorization');
  return querySecret === secret || authHeader === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 });
  }

  try {
    await query('UPDATE public.sending_accounts SET sent_today = 0 WHERE sent_today <> 0');
    return NextResponse.json({ success: true, resetAt: new Date().toISOString() });
  } catch (err) {
    console.error('Cron reset-daily error:', err);
    return NextResponse.json({ error: 'Cron reset-daily failed' }, { status: 500 });
  }
}

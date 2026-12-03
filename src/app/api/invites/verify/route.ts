import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db';
import { ensureRuntimeSchema } from '@/lib/schema';
import { hashInviteToken } from '@/lib/b2b-invite';

/**
 * Dành cho máy chủ sàn B2B (không gọi từ trình duyệt).
 * Header: Authorization: Bearer <B2B_PLATFORM_SECRET>
 * Body:   { "token": "...", "consume": true|false }
 *  - consume=false: chỉ kiểm tra, trả về email, vai trò, công ty để điền sẵn form kích hoạt.
 *  - consume=true: đánh dấu link đã dùng và chuyển khách sang trạng thái "Đã lên sàn B2B".
 */
function authorized(req: NextRequest): boolean {
  const secret = process.env.B2B_PLATFORM_SECRET;
  if (!secret) return false;
  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ valid: false, error: 'unauthorized' }, { status: 401 });
  }
  const pool = getPool();
  if (!pool) return NextResponse.json({ valid: false, error: 'database_not_configured' }, { status: 500 });

  let token: unknown;
  let consume: unknown;
  try {
    ({ token, consume } = await req.json());
  } catch {
    return NextResponse.json({ valid: false, error: 'invalid_body' }, { status: 400 });
  }
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) {
    return NextResponse.json({ valid: false, error: 'invalid_token' }, { status: 400 });
  }

  await ensureRuntimeSchema();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const res = await client.query<{
      id: string;
      lead_id: string;
      email: string;
      role_type: string;
      company_name: string | null;
      expires_at: string;
      used_at: string | null;
      first_name: string | null;
      last_name: string | null;
      country: string | null;
      hs_code: string | null;
      product_category: string | null;
    }>(
      `SELECT i.id, i.lead_id, i.email, i.role_type, i.company_name, i.expires_at, i.used_at,
              l.first_name, l.last_name, l.country, l.hs_code, l.product_category
       FROM public.b2b_invites i
       JOIN public.leads l ON l.id = i.lead_id
       WHERE i.token_hash = $1
       FOR UPDATE OF i`,
      [hashInviteToken(token)]
    );
    const invite = res.rows[0];
    if (!invite) {
      await client.query('ROLLBACK');
      return NextResponse.json({ valid: false, error: 'not_found' }, { status: 404 });
    }
    if (invite.used_at) {
      await client.query('ROLLBACK');
      return NextResponse.json({ valid: false, error: 'already_used' }, { status: 410 });
    }
    if (new Date(invite.expires_at).getTime() < Date.now()) {
      await client.query('ROLLBACK');
      return NextResponse.json({ valid: false, error: 'expired' }, { status: 410 });
    }

    if (consume === true) {
      await client.query('UPDATE public.b2b_invites SET used_at = now() WHERE id = $1', [invite.id]);
      await client.query("UPDATE public.leads SET status = 'onboarded_b2b' WHERE id = $1", [invite.lead_id]);
      await client.query(
        `UPDATE public.campaign_leads SET is_completed = true, stopped_reason = 'onboarded_b2b'
         WHERE lead_id = $1 AND is_completed = false`,
        [invite.lead_id]
      );
    }
    await client.query('COMMIT');

    return NextResponse.json({
      valid: true,
      consumed: consume === true,
      email: invite.email,
      role: invite.role_type,
      company_name: invite.company_name,
      first_name: invite.first_name,
      last_name: invite.last_name,
      country: invite.country,
      hs_code: invite.hs_code,
      product_category: invite.product_category,
      expires_at: invite.expires_at,
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Invite verify error:', err);
    return NextResponse.json({ valid: false, error: 'server_error' }, { status: 500 });
  } finally {
    client.release();
  }
}

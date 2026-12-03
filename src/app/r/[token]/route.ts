import { connection, NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';
import { ensureRuntimeSchema } from '@/lib/schema';
import {
  DEFAULT_CTA_URL,
  normalizeCtaUrl,
  readClickToken,
  SCANNER_GRACE_SECONDS,
  withUtm,
} from '@/lib/click-tracking';

/**
 * Link trong email chiến dịch: ghi nhận khách bấm rồi chuyển ngay sang trang sàn.
 * Khách đã bấm thì thôi nhận email nhắc, vì email đã đạt mục tiêu.
 * Link hỏng hoặc lỗi database vẫn chuyển sang trang sàn, khách không bao giờ thấy trang lỗi.
 */
async function handle(req: NextRequest, token: string, record: boolean) {
  await connection();
  let destination = DEFAULT_CTA_URL;
  const parsed = readClickToken(token);
  if (!parsed || !isDatabaseConfigured()) return NextResponse.redirect(destination, 302);

  try {
    await ensureRuntimeSchema();
    const rows = await query<{ lead_id: string; campaign_id: string; cta_url: string | null }>(
      `SELECT cl.lead_id, cl.campaign_id, c.cta_url
       FROM public.campaign_leads cl
       JOIN public.campaigns c ON c.id = cl.campaign_id
       WHERE cl.id = $1`,
      [parsed.campaignLeadId]
    );
    const row = rows[0];
    if (!row) return NextResponse.redirect(destination, 302);
    destination = withUtm(normalizeCtaUrl(row.cta_url) || DEFAULT_CTA_URL, row.campaign_id);

    // Máy quét bảo mật mở link ngay khi thư vừa tới: không tính là khách bấm
    const age = (Date.now() - parsed.issuedAt) / 1000;
    if (record && age >= SCANNER_GRACE_SECONDS) {
      await query(
        `UPDATE public.campaign_leads
         SET clicked_at = COALESCE(clicked_at, now()),
             click_count = click_count + 1,
             is_completed = true,
             stopped_reason = COALESCE(stopped_reason, CASE WHEN is_completed THEN NULL ELSE 'clicked' END)
         WHERE id = $1`,
        [parsed.campaignLeadId]
      );
      await query('UPDATE public.leads SET last_clicked_at = now() WHERE id = $1', [row.lead_id]);
    }
  } catch (err) {
    console.error('Click tracking error:', err);
  }
  return NextResponse.redirect(destination, 302);
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  return handle(req, token, true);
}

/** Một số trình kiểm tra link chỉ gửi HEAD: chuyển hướng nhưng không ghi nhận. */
export async function HEAD(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  return handle(req, token, false);
}

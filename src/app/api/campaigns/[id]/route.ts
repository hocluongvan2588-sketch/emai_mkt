import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { isDatabaseConfigured, query } from '@/lib/db';
import { ensureRuntimeSchema } from '@/lib/schema';
import { isUuid } from '@/lib/campaign-leads';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  if (!isDatabaseConfigured()) return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Mã chiến dịch không hợp lệ' }, { status: 400 });

  try {
    await ensureRuntimeSchema();
    const campaigns = await query(
      `SELECT c.*,
         COALESCE(stats.leads_count, 0)::int AS leads_count,
         COALESCE(stats.sent_count, 0)::int AS sent_count,
         COALESCE(stats.replied_count, 0)::int AS replied_count,
         COALESCE(stats.clicked_count, 0)::int AS clicked_count
       FROM public.campaigns c
       LEFT JOIN (
         SELECT campaign_id, count(*)::int AS leads_count,
           count(*) FILTER (WHERE current_step >= 1)::int AS sent_count,
           count(*) FILTER (WHERE stopped_reason = 'replied')::int AS replied_count,
           count(*) FILTER (WHERE clicked_at IS NOT NULL)::int AS clicked_count
         FROM public.campaign_leads GROUP BY campaign_id
       ) stats ON stats.campaign_id = c.id
       WHERE c.id = $1 LIMIT 1`,
      [id]
    );
    const campaign = campaigns[0];
    if (!campaign) return NextResponse.json({ error: 'Không tìm thấy chiến dịch' }, { status: 404 });

    const url = new URL(req.url);
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get('pageSize')) || 50));
    const search = (url.searchParams.get('q') || '').trim().slice(0, 200);
    const offset = (page - 1) * pageSize;

    const [steps, accounts, leadRows, totalRows] = await Promise.all([
      query(
        `SELECT id, campaign_id, step_order, delay_days, subject_template, body_template
         FROM public.campaign_steps WHERE campaign_id = $1 ORDER BY step_order`,
        [id]
      ),
      query(
        `SELECT id, email, sender_name, status FROM public.sending_accounts
         WHERE id = ANY($1::uuid[]) ORDER BY email`,
        [campaign.sending_account_ids || []]
      ),
      query(
        `SELECT cl.id AS campaign_lead_id, cl.lead_id, l.email, l.first_name, l.last_name,
                l.company_name, l.status AS lead_status, cl.current_step, cl.next_send_at,
                cl.is_completed, cl.stopped_reason, cl.clicked_at, cl.click_count,
                last_msg.sent_at AS last_sent_at
         FROM public.campaign_leads cl
         JOIN public.leads l ON l.id = cl.lead_id
         LEFT JOIN LATERAL (
           SELECT m.sent_at FROM public.email_threads t
           JOIN public.email_messages m ON m.thread_id = t.id
           WHERE t.campaign_id = cl.campaign_id AND t.lead_id = cl.lead_id
             AND m.direction = 'outbound'
           ORDER BY m.sent_at DESC LIMIT 1
         ) last_msg ON true
         WHERE cl.campaign_id = $1
           AND ($2 = '' OR l.email ILIKE '%' || $2 || '%' OR l.company_name ILIKE '%' || $2 || '%'
                OR l.first_name ILIKE '%' || $2 || '%' OR l.last_name ILIKE '%' || $2 || '%')
         ORDER BY cl.created_at DESC
         LIMIT $3 OFFSET $4`,
        [id, search, pageSize, offset]
      ),
      query<{ total: string }>(
        `SELECT count(*)::text AS total FROM public.campaign_leads cl
         JOIN public.leads l ON l.id = cl.lead_id
         WHERE cl.campaign_id = $1
           AND ($2 = '' OR l.email ILIKE '%' || $2 || '%' OR l.company_name ILIKE '%' || $2 || '%'
                OR l.first_name ILIKE '%' || $2 || '%' OR l.last_name ILIKE '%' || $2 || '%')`,
        [id, search]
      ),
    ]);

    return NextResponse.json({
      campaign,
      steps,
      accounts,
      leads: leadRows,
      total: Number(totalRows[0]?.total || 0),
      page,
      pageSize,
    });
  } catch (err) {
    console.error('GET /api/campaigns/[id] error:', err);
    return NextResponse.json({ error: 'Không tải được chi tiết chiến dịch' }, { status: 500 });
  }
}

import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth';
import { getPool, isDatabaseConfigured, query } from '@/lib/db';
import { ensureRuntimeSchema } from '@/lib/schema';
import { isUuid, uuidList } from '@/lib/campaign-leads';
import { DEFAULT_CTA_TEXT, normalizeCtaUrl } from '@/lib/click-tracking';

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

    const [steps, accounts, availableAccounts, leadRows, totalRows] = await Promise.all([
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
        `SELECT id, email, sender_name, status FROM public.sending_accounts
         WHERE account_type = 'outreach_satellite' ORDER BY status, email`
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
      availableAccounts,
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

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  if (!isDatabaseConfigured()) return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  const { id } = await params;
  if (!isUuid(id)) return NextResponse.json({ error: 'Mã chiến dịch không hợp lệ' }, { status: 400 });

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 }); }

  const name = String(body.name || '').trim();
  const startHour = Number(body.start_hour);
  const endHour = Number(body.end_hour);
  const timezone = String(body.target_timezone || '').trim();
  const scheduleDays = Array.isArray(body.schedule_days)
    ? [...new Set(body.schedule_days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))]
    : [];
  const accountIds = uuidList(body.sending_account_ids, 100);
  const steps = Array.isArray(body.steps) ? body.steps.slice(0, 10) as Record<string, unknown>[] : [];
  const minDelay = Number(body.min_delay_seconds);
  const maxDelay = Number(body.max_delay_seconds);
  const plainTextOnly = Boolean(body.plain_text_only);
  const ctaText = String(body.cta_text || DEFAULT_CTA_TEXT).trim().slice(0, 80);
  const ctaUrl = plainTextOnly ? null : normalizeCtaUrl(body.cta_url);

  if (!name) return NextResponse.json({ error: 'Tên chiến dịch không được để trống' }, { status: 400 });
  if (!Number.isInteger(startHour) || !Number.isInteger(endHour) || startHour < 0 || endHour > 23 || startHour >= endHour) {
    return NextResponse.json({ error: 'Khung giờ gửi không hợp lệ' }, { status: 400 });
  }
  if (!scheduleDays.length) return NextResponse.json({ error: 'Chọn ít nhất một ngày gửi' }, { status: 400 });
  if (!accountIds.length) return NextResponse.json({ error: 'Chọn ít nhất một hộp thư gửi' }, { status: 400 });
  if (!plainTextOnly && !ctaUrl) return NextResponse.json({ error: 'URL nút bấm không hợp lệ' }, { status: 400 });
  if (!steps.length || !String(steps[0]?.subject_template || '').trim() || !String(steps[0]?.body_template || '').trim()) {
    return NextResponse.json({ error: 'Email đầu tiên cần có tiêu đề và nội dung' }, { status: 400 });
  }
  if (!Number.isInteger(minDelay) || !Number.isInteger(maxDelay) || minDelay < 30 || maxDelay < minDelay || maxDelay > 86400) {
    return NextResponse.json({ error: 'Khoảng nghỉ giữa các email không hợp lệ (tối thiểu 30 giây)' }, { status: 400 });
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    return NextResponse.json({ error: 'Múi giờ không hợp lệ' }, { status: 400 });
  }
  for (const [index, step] of steps.entries()) {
    if (!String(step.body_template || '').trim()) return NextResponse.json({ error: `Email bước ${index + 1} chưa có nội dung` }, { status: 400 });
    if (index === 0 && !String(step.subject_template || '').trim()) return NextResponse.json({ error: 'Email đầu tiên cần có tiêu đề' }, { status: 400 });
  }

  const pool = getPool();
  if (!pool) return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  const client = await pool.connect();
  try {
    await ensureRuntimeSchema();
    await client.query('BEGIN');
    const exists = await client.query('SELECT id FROM public.campaigns WHERE id = $1 FOR UPDATE', [id]);
    if (!exists.rowCount) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Không tìm thấy chiến dịch' }, { status: 404 });
    }
    const validAccounts = await client.query(
      `SELECT id FROM public.sending_accounts WHERE id = ANY($1::uuid[]) AND account_type = 'outreach_satellite'`,
      [accountIds]
    );
    if (validAccounts.rowCount !== accountIds.length) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Một hoặc nhiều hộp thư gửi không hợp lệ' }, { status: 400 });
    }
    await client.query(
      `UPDATE public.campaigns SET name = $2, sending_account_ids = $3, schedule_days = $4,
       start_hour = $5, end_hour = $6, target_timezone = $7, min_delay_seconds = $8,
       max_delay_seconds = $9, plain_text_only = $10, cta_text = $11, cta_url = $12,
       updated_at = now() WHERE id = $1`,
      [id, name.slice(0, 200), validAccounts.rows.map((r) => r.id), scheduleDays, startHour, endHour, timezone,
        minDelay, maxDelay, plainTextOnly, plainTextOnly ? null : ctaText, ctaUrl]
    );
    await client.query('DELETE FROM public.campaign_steps WHERE campaign_id = $1', [id]);
    for (const [index, step] of steps.entries()) {
      await client.query(
        `INSERT INTO public.campaign_steps (campaign_id, step_order, delay_days, subject_template, body_template)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, index + 1, index === 0 ? 0 : Math.min(60, Math.max(1, Number(step.delay_days) || 1)),
          String(step.subject_template || '').trim().slice(0, 500), String(step.body_template || '').slice(0, 20000)]
      );
    }
    await client.query('COMMIT');
    return NextResponse.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('PATCH /api/campaigns/[id] error:', err);
    return NextResponse.json({ error: 'Không lưu được thay đổi chiến dịch' }, { status: 500 });
  } finally {
    client.release();
  }
}

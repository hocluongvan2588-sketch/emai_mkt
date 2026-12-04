import { connection, NextRequest, NextResponse } from 'next/server';
import { getPool, isDatabaseConfigured, query } from '@/lib/db';
import { getSessionUser, requireUser } from '@/lib/auth';
import { INSERT_CAMPAIGN_LEADS_SQL, isUuid, uuidList } from '@/lib/campaign-leads';
import { ensureRuntimeSchema } from '@/lib/schema';
import { DEFAULT_CTA_TEXT, normalizeCtaUrl } from '@/lib/click-tracking';


export async function GET() {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  await connection();
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ campaigns: [] });
  }
  try {
    await ensureRuntimeSchema();
    const campaigns = await query(
      `SELECT c.*,
         COALESCE(s.leads_count, 0) AS leads_count,
         COALESCE(s.sent_count, 0) AS sent_count,
         COALESCE(s.replied_count, 0) AS replied_count,
         COALESCE(s.clicked_count, 0) AS clicked_count
       FROM public.campaigns c
       LEFT JOIN (
         SELECT campaign_id,
           count(*)::int AS leads_count,
           (count(*) FILTER (WHERE current_step >= 1))::int AS sent_count,
           (count(*) FILTER (WHERE stopped_reason = 'replied'))::int AS replied_count,
           (count(*) FILTER (WHERE clicked_at IS NOT NULL))::int AS clicked_count
         FROM public.campaign_leads
         GROUP BY campaign_id
       ) s ON s.campaign_id = c.id
       ORDER BY c.created_at DESC`
    );
    return NextResponse.json({ campaigns });
  } catch (err) {
    console.error('GET /api/campaigns error:', err);
    return NextResponse.json({ error: 'Lỗi tải danh sách chiến dịch' }, { status: 500 });
  }
}

interface StepInput {
  step_order?: number;
  delay_days?: number;
  subject_template?: string;
  body_template?: string;
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập lại' }, { status: 401 });
  }
  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }

  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const accountIds = uuidList(body.sending_account_ids, 100);
  const leadIds = uuidList(body.lead_ids);
  const steps = (Array.isArray(body.steps) ? (body.steps as StepInput[]) : [])
    .filter((s) => s && String(s.body_template || '').trim())
    .slice(0, 10);

  if (!name) return NextResponse.json({ error: 'Chưa đặt tên chiến dịch' }, { status: 400 });
  if (leadIds.length === 0) {
    return NextResponse.json({ error: 'Chưa chọn khách hàng nào cho chiến dịch' }, { status: 400 });
  }
  if (accountIds.length === 0) {
    return NextResponse.json({ error: 'Chưa chọn hộp thư gửi nào' }, { status: 400 });
  }
  if (steps.length === 0 || !String(steps[0].subject_template || '').trim()) {
    return NextResponse.json({ error: 'Email mở đầu cần có tiêu đề và nội dung' }, { status: 400 });
  }

  // Giờ hợp lệ 0-23 (ràng buộc trong database), giờ bắt đầu phải nhỏ hơn giờ kết thúc
  const startHour = Math.min(22, Math.max(0, Math.floor(Number(body.start_hour ?? 8) || 0)));
  const endHour = Math.min(23, Math.max(startHour + 1, Math.floor(Number(body.end_hour ?? 17) || 17)));
  const minDelay = Math.max(30, Number(body.min_delay_seconds) || 240);
  const maxDelay = Math.max(minDelay, Number(body.max_delay_seconds) || 600);
  const targetType = body.target_type === 'supplier' ? 'supplier' : 'buyer';

  // Kiểu email: chữ thường, hoặc chữ + nút bấm dẫn tới trang sàn
  const withButton = body.email_format === 'button';
  const ctaText = withButton
    ? (typeof body.cta_text === 'string' && body.cta_text.trim()
        ? body.cta_text.trim()
        : DEFAULT_CTA_TEXT
      ).slice(0, 80)
    : null;
  const ctaUrl = withButton ? normalizeCtaUrl(body.cta_url) : null;
  if (withButton && !ctaUrl) {
    return NextResponse.json(
      { error: 'Địa chỉ trang sàn cho nút bấm không hợp lệ, ví dụ https://veximtrade.com' },
      { status: 400 }
    );
  }

  const client = await pool.connect();
  try {
    await ensureRuntimeSchema();
    await client.query('BEGIN');

    const accountCheck = await client.query<{ id: string }>(
      `SELECT id FROM public.sending_accounts WHERE id = ANY($1::uuid[])`,
      [accountIds]
    );
    if (accountCheck.rowCount === 0) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Hộp thư gửi đã chọn không tồn tại' }, { status: 400 });
    }

    const campaignRes = await client.query<{ id: string }>(
      `INSERT INTO public.campaigns
       (name, target_type, status, sending_account_ids, schedule_days, start_hour, end_hour, target_timezone,
        min_delay_seconds, max_delay_seconds, plain_text_only, cta_text, cta_url)
       VALUES ($1, $2, 'active', $3, '{1,2,3,4,5}', $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        name.slice(0, 200),
        targetType,
        accountCheck.rows.map((r) => r.id),
        startHour,
        endHour,
        typeof body.target_timezone === 'string' && body.target_timezone
          ? body.target_timezone
          : targetType === 'supplier'
            ? 'Asia/Ho_Chi_Minh'
            : 'America/New_York',
        minDelay,
        maxDelay,
        !withButton,
        ctaText,
        ctaUrl,
      ]
    );
    const campaign = campaignRes.rows[0];

    let order = 0;
    for (const step of steps) {
      order++;
      await client.query(
        `INSERT INTO public.campaign_steps (campaign_id, step_order, delay_days, subject_template, body_template)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          campaign.id,
          order,
          order === 1 ? 0 : Math.min(60, Math.max(1, Number(step.delay_days) || 1)),
          // Bước 2+ có tiêu đề riêng thì gửi thành email mới; để trống thì gửi nối tiếp "Re: <tiêu đề email đầu>"
          String(step.subject_template || '').trim().slice(0, 500),
          String(step.body_template).slice(0, 20000),
        ]
      );
    }

    const added = await client.query(INSERT_CAMPAIGN_LEADS_SQL, [campaign.id, leadIds]);
    if (added.rowCount === 0) {
      await client.query('ROLLBACK');
      return NextResponse.json(
        { error: 'Không có khách hàng hợp lệ để gửi (đã lỗi mail hoặc hủy nhận)' },
        { status: 400 }
      );
    }

    await client.query('COMMIT');
    return NextResponse.json({
      success: true,
      campaign: { ...campaign, leads_count: added.rowCount, sent_count: 0, replied_count: 0 },
      leadsAdded: added.rowCount,
      leadsExcluded: leadIds.length - (added.rowCount ?? 0),
    });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('POST /api/campaigns error:', err);
    return NextResponse.json({ error: 'Lỗi tạo chiến dịch' }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập lại' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }
  try {
    const { id, status } = await req.json();
    if (!isUuid(id) || !['active', 'paused'].includes(status)) {
      return NextResponse.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 });
    }
    const rows = await query(
      'UPDATE public.campaigns SET status = $1 WHERE id = $2 RETURNING *',
      [status, id]
    );
    return NextResponse.json({ success: true, campaign: rows[0] });
  } catch (err) {
    console.error('PATCH /api/campaigns error:', err);
    return NextResponse.json({ error: 'Lỗi cập nhật trạng thái chiến dịch' }, { status: 500 });
  }
}

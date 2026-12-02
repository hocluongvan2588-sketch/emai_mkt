import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ campaigns: [] });
  }
  try {
    const campaigns = await query(
      'SELECT * FROM public.campaigns ORDER BY created_at DESC'
    );
    return NextResponse.json({ campaigns });
  } catch (err) {
    console.error('GET /api/campaigns error:', err);
    return NextResponse.json({ error: 'Lỗi tải danh sách chiến dịch' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }
  try {
    const body = await req.json();
    const rows = await query<{ id: string }>(
      `INSERT INTO public.campaigns
       (name, target_type, status, sending_account_ids, schedule_days, start_hour, end_hour, target_timezone, min_delay_seconds, max_delay_seconds)
       VALUES ($1, $2, 'active', $3, '{1,2,3,4,5}', $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        body.name,
        body.target_type || 'buyer',
        body.sending_account_ids || [],
        Number(body.start_hour) || 8,
        Number(body.end_hour) || 17,
        body.target_timezone || 'America/New_York',
        Number(body.min_delay_seconds) || 240,
        Number(body.max_delay_seconds) || 600,
      ]
    );

    const campaign = rows[0];
    if (campaign && Array.isArray(body.steps)) {
      for (const step of body.steps) {
        await query(
          `INSERT INTO public.campaign_steps (campaign_id, step_order, delay_days, subject_template, body_template)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            campaign.id,
            step.step_order,
            step.delay_days || 0,
            step.subject_template || '',
            step.body_template || '',
          ]
        );
      }
    }

    return NextResponse.json({ success: true, campaign });
  } catch (err) {
    console.error('POST /api/campaigns error:', err);
    return NextResponse.json({ error: 'Lỗi tạo chiến dịch' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }
  try {
    const { id, status } = await req.json();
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

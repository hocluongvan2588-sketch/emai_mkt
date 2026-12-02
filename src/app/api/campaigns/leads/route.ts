import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';
import { getSessionUser } from '@/lib/auth';
import { INSERT_CAMPAIGN_LEADS_SQL, isUuid, uuidList } from '@/lib/campaign-leads';

/** Thêm khách hàng vào một chiến dịch đã có. body = { campaign_id, lead_ids } */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập lại' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }
  try {
    const body = await req.json();
    const leadIds = uuidList(body?.lead_ids);
    if (!isUuid(body?.campaign_id) || leadIds.length === 0) {
      return NextResponse.json({ error: 'Chưa chọn khách hàng nào' }, { status: 400 });
    }
    const exists = await query('SELECT id FROM public.campaigns WHERE id = $1', [body.campaign_id]);
    if (exists.length === 0) {
      return NextResponse.json({ error: 'Không tìm thấy chiến dịch' }, { status: 404 });
    }
    const rows = await query(INSERT_CAMPAIGN_LEADS_SQL, [body.campaign_id, leadIds]);
    return NextResponse.json({
      success: true,
      added: rows.length,
      skipped: leadIds.length - rows.length,
    });
  } catch (err) {
    console.error('POST /api/campaigns/leads error:', err);
    return NextResponse.json({ error: 'Lỗi thêm khách hàng vào chiến dịch' }, { status: 500 });
  }
}

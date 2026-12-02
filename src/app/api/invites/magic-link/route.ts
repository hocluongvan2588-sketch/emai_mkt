import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { isUuid } from '@/lib/campaign-leads';
import { ensureRuntimeSchema } from '@/lib/schema';
import { b2bPlatformUrl, createInviteToken, INVITE_TTL_HOURS } from '@/lib/b2b-invite';

/**
 * Tạo link mời khách lên sàn B2B. Token được lưu (dạng băm) kèm hạn dùng 72 giờ;
 * sàn B2B gọi /api/invites/verify để kiểm tra và kích hoạt.
 */
export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (user instanceof NextResponse) return user;
  try {
    const { leadId } = await req.json();
    if (!isUuid(leadId)) return NextResponse.json({ error: 'Thiếu thông tin khách hàng' }, { status: 400 });

    await ensureRuntimeSchema();
    const leads = await query<{
      id: string;
      email: string;
      first_name: string | null;
      company_name: string | null;
      role_type: 'buyer' | 'supplier';
      status: string;
    }>('SELECT id, email, first_name, company_name, role_type, status FROM public.leads WHERE id = $1', [leadId]);
    const lead = leads[0];
    if (!lead) return NextResponse.json({ error: 'Không tìm thấy khách hàng' }, { status: 404 });
    if (lead.status === 'unsubscribed') {
      return NextResponse.json({ error: 'Khách đã hủy nhận email, không gửi lời mời' }, { status: 400 });
    }
    if (lead.status === 'onboarded_b2b') {
      return NextResponse.json({ error: 'Khách này đã kích hoạt tài khoản trên sàn B2B' }, { status: 400 });
    }

    const { token, hash } = createInviteToken();
    await query(
      `INSERT INTO public.b2b_invites (token_hash, lead_id, email, role_type, company_name, created_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(hours => $7))`,
      [hash, lead.id, lead.email, lead.role_type, lead.company_name, user.id, INVITE_TTL_HOURS]
    );
    await query(
      "UPDATE public.leads SET status = 'interested' WHERE id = $1 AND status IN ('new', 'contacted', 'replied')",
      [lead.id]
    );

    const params = new URLSearchParams({ token, email: lead.email, role: lead.role_type });
    const magicLink = `${b2bPlatformUrl()}/activate?${params.toString()}`;

    const company = lead.company_name || '';
    const suggestedMessage =
      lead.role_type === 'supplier'
        ? `Chào ${lead.first_name || company || 'anh/chị'},\n\nVexim đã khởi tạo sẵn hồ sơ Nhà cung cấp cho ${company || 'Quý công ty'} trên sàn B2B Vexim. Anh/chị bấm vào link dưới đây để kích hoạt tài khoản và nhận yêu cầu báo giá (RFQ) trực tiếp từ Buyer quốc tế:\n\n${magicLink}\n\nLink có hiệu lực trong ${INVITE_TTL_HOURS} giờ.\n\nTrân trọng,\nĐội ngũ Vexim Global`
        : `Hi ${lead.first_name || company || 'there'},\n\nWe have prepared a verified Buyer account${company ? ` for ${company}` : ''} on the Vexim B2B Platform. Please use the link below to activate it and view factory profiles, certificates and FOB pricing:\n\n${magicLink}\n\nThe link is valid for ${INVITE_TTL_HOURS} hours.\n\nBest regards,\nVexim Global Team`;

    return NextResponse.json({ success: true, magicLink, suggestedMessage, expiresInHours: INVITE_TTL_HOURS });
  } catch (err) {
    console.error('Magic link error:', err);
    return NextResponse.json({ error: 'Không thể tạo link mời sàn B2B' }, { status: 500 });
  }
}

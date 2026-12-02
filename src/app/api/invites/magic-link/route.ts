import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { leadId, email, companyName, roleType } = body;

    if (!email) {
      return NextResponse.json(
        { error: 'Thiếu địa chỉ email khách hàng' },
        { status: 400 }
      );
    }

    const token = crypto.randomBytes(24).toString('hex');
    const baseUrl = process.env.NEXT_PUBLIC_B2B_PLATFORM_URL || 'https://b2b.vexim.vn';
    const magicLink = `${baseUrl}/activate?token=${token}&email=${encodeURIComponent(email)}&role=${roleType || 'buyer'}`;

    const supabase = createSupabaseAdminClient();
    if (supabase && leadId) {
      await supabase
        .from('leads')
        .update({ status: 'interested' })
        .eq('id', leadId);
    }

    const suggestedMessage =
      roleType === 'supplier'
        ? `Chào ${companyName || 'Quý công ty'},\n\nVexim đã khởi tạo sẵn hồ sơ Nhà cung cấp cho ${companyName || 'Quý công ty'} trên sàn B2B Vexim. Anh/chị vui lòng bấm vào link kích hoạt bên dưới để đăng nhập và nhận yêu cầu báo giá (RFQ) trực tiếp từ Buyer Mỹ:\n\n${magicLink}\n\nTrân trọng,\nĐội ngũ Vexim Global`
        : `Hi ${companyName || 'there'},\n\nWe have prepared your verified Buyer account on the Vexim B2B Platform. Please click the magic link below to activate your account and view factory profiles, FDA/FSC certificates, and FOB pricing:\n\n${magicLink}\n\nBest regards,\nVexim Global Team`;

    return NextResponse.json({
      success: true,
      magicLink,
      suggestedMessage,
      expiresInHours: 72,
    });
  } catch (err) {
    console.error('Magic link error:', err);
    return NextResponse.json(
      { error: 'Không thể tạo Magic Link mời sàn B2B' },
      { status: 500 }
    );
  }
}

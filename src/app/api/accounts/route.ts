import { NextRequest, NextResponse } from 'next/server';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { encryptSecret } from '@/lib/crypto';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      email,
      sender_name,
      provider,
      account_type,
      smtp_host,
      smtp_port,
      smtp_user,
      smtp_password,
      imap_host,
      imap_port,
      daily_limit,
    } = body;

    if (!email || !sender_name) {
      return NextResponse.json(
        { error: 'Vui lòng nhập đầy đủ Email và Tên người gửi' },
        { status: 400 }
      );
    }

    const encryptedPass = smtp_password ? encryptSecret(smtp_password) : null;

    const supabase = createSupabaseAdminClient();
    if (supabase) {
      const { data, error } = await supabase
        .from('sending_accounts')
        .insert({
          email,
          sender_name,
          provider: provider || 'google',
          account_type: account_type || 'outreach_satellite',
          smtp_host,
          smtp_port: Number(smtp_port) || 587,
          smtp_user: smtp_user || email,
          smtp_pass_encrypted: encryptedPass,
          imap_host,
          imap_port: Number(imap_port) || 993,
          daily_limit: Number(daily_limit) || 30,
          sent_today: 0,
          warmup_enabled: true,
          health_score: 100,
          status: 'active',
        })
        .select()
        .single();

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ success: true, account: data });
    }

    return NextResponse.json({
      success: true,
      mode: 'mock_sandbox',
      account: {
        id: `acc-${Date.now()}`,
        email,
        sender_name,
        provider: provider || 'google',
        account_type: account_type || 'outreach_satellite',
        daily_limit: Number(daily_limit) || 30,
        sent_today: 0,
        warmup_enabled: true,
        health_score: 100,
        status: 'active',
      },
    });
  } catch (err) {
    console.error('Create account error:', err);
    return NextResponse.json(
      { error: 'Lỗi khi thêm hộp thư gửi mới' },
      { status: 500 }
    );
  }
}

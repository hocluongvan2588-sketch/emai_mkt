import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';
import { encryptSecret } from '@/lib/crypto';
import { getSessionUser, requireUser } from '@/lib/auth';

export async function GET() {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ accounts: [] });
  }
  try {
    const accounts = await query(
      `SELECT id, email, sender_name, provider, account_type, smtp_host, smtp_port,
              imap_host, imap_port, daily_limit, sent_today, warmup_enabled, health_score,
              status, last_error, created_at
       FROM public.sending_accounts
       ORDER BY created_at DESC`
    );
    return NextResponse.json({ accounts });
  } catch (err) {
    console.error('GET /api/accounts error:', err);
    return NextResponse.json({ error: 'Lỗi tải danh sách hộp thư' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Chỉ Quản trị viên (Admin) mới có quyền thêm hộp thư gửi' },
      { status: 403 }
    );
  }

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

    if (!isDatabaseConfigured()) {
      return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
    }

    const encryptedPass = smtp_password ? encryptSecret(smtp_password) : null;
    const rows = await query(
      `INSERT INTO public.sending_accounts
       (email, sender_name, provider, account_type, smtp_host, smtp_port, smtp_user, smtp_pass_encrypted, imap_host, imap_port, daily_limit, sent_today, warmup_enabled, health_score, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0, true, 100, 'active')
       RETURNING id, email, sender_name, provider, account_type, daily_limit, sent_today, warmup_enabled, health_score, status`,
      [
        email,
        sender_name,
        provider || 'google',
        account_type || 'outreach_satellite',
        smtp_host || null,
        Number(smtp_port) || 587,
        smtp_user || email,
        encryptedPass,
        imap_host || null,
        Number(imap_port) || 993,
        Number(daily_limit) || 30,
      ]
    );

    return NextResponse.json({ success: true, account: rows[0] });
  } catch (err) {
    console.error('Create account error:', err);
    return NextResponse.json(
      { error: 'Lỗi khi thêm hộp thư gửi mới' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Chỉ Quản trị viên (Admin) mới có quyền thay đổi trạng thái hộp thư' },
      { status: 403 }
    );
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }
  try {
    const { id, status } = await req.json();
    const rows = await query(
      'UPDATE public.sending_accounts SET status = $1 WHERE id = $2 RETURNING id, status',
      [status, id]
    );
    return NextResponse.json({ success: true, account: rows[0] });
  } catch (err) {
    console.error('PATCH /api/accounts error:', err);
    return NextResponse.json({ error: 'Lỗi cập nhật hộp thư' }, { status: 500 });
  }
}

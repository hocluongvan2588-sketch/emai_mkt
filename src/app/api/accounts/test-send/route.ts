import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { isDatabaseConfigured, query } from '@/lib/db';
import { decryptSecret } from '@/lib/crypto';
import { isUuid } from '@/lib/campaign-leads';
import { isValidEmail } from '@/lib/lead-import';
import { sendTestMail, SMTP_PORTS } from '@/lib/mail-test';

export const maxDuration = 40;

const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

interface StoredAccountRow {
  id: string;
  email: string;
  sender_name: string;
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_user: string | null;
  smtp_pass_encrypted: string | null;
  signature: string | null;
}

/**
 * Gửi 1 email kiểm tra thực tế (không lưu vào danh bạ hay chiến dịch).
 * - Truyền `account_id`: dùng cấu hình SMTP đã lưu trong database.
 * - Không có `account_id`: dùng thông tin SMTP đang nhập trong form cấu hình.
 */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 });
  }

  const toEmail = String(body.to_email || '').trim();
  if (!isValidEmail(toEmail)) {
    return NextResponse.json({ error: 'Địa chỉ email nhận test không hợp lệ' }, { status: 400 });
  }

  const accountId = body.account_id ? String(body.account_id).trim() : '';

  if (accountId) {
    if (!isUuid(accountId)) {
      return NextResponse.json({ error: 'Mã hộp thư không hợp lệ' }, { status: 400 });
    }
    if (!isDatabaseConfigured()) {
      return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
    }
    const rows = await query<StoredAccountRow>(
      `SELECT id, email, sender_name, smtp_host, smtp_port, smtp_user, smtp_pass_encrypted, signature
       FROM public.sending_accounts WHERE id = $1 LIMIT 1`,
      [accountId]
    );
    const acc = rows[0];
    if (!acc) {
      return NextResponse.json({ error: 'Không tìm thấy hộp thư' }, { status: 404 });
    }
    if (!acc.smtp_host || !acc.smtp_pass_encrypted) {
      return NextResponse.json(
        { error: 'Hộp thư này chưa có đủ máy chủ SMTP hoặc mật khẩu' },
        { status: 400 }
      );
    }

    let password: string;
    try {
      password = decryptSecret(acc.smtp_pass_encrypted);
    } catch {
      return NextResponse.json(
        { error: 'Không giải mã được mật khẩu SMTP (kiểm tra ENCRYPTION_KEY)' },
        { status: 500 }
      );
    }

    const result = await sendTestMail({
      smtp_host: acc.smtp_host,
      smtp_port: acc.smtp_port || 587,
      user: acc.smtp_user || acc.email,
      password,
      from_email: acc.email,
      sender_name: acc.sender_name,
      to_email: toEmail,
      signature: acc.signature,
    });
    return NextResponse.json(result);
  }

  const fromEmail = String(body.email || '').trim();
  if (!isValidEmail(fromEmail)) {
    return NextResponse.json({ error: 'Địa chỉ email gửi không hợp lệ' }, { status: 400 });
  }
  const smtpHost = String(body.smtp_host || '').trim().toLowerCase();
  const smtpPort = Number(body.smtp_port) || 587;
  const user = String(body.smtp_user || fromEmail).trim();
  const password = String(body.smtp_password || '');
  const senderName = String(body.sender_name || '').trim();
  const signature = typeof body.signature === 'string' ? body.signature : '';

  if (!HOST_RE.test(smtpHost)) {
    return NextResponse.json({ error: 'Địa chỉ máy chủ gửi (SMTP) không hợp lệ' }, { status: 400 });
  }
  if (!SMTP_PORTS.includes(smtpPort)) {
    return NextResponse.json(
      { error: `Cổng SMTP chỉ nhận ${SMTP_PORTS.join(', ')}` },
      { status: 400 }
    );
  }
  if (!user || !password) {
    return NextResponse.json({ error: 'Cần nhập tên đăng nhập và mật khẩu SMTP' }, { status: 400 });
  }

  const result = await sendTestMail({
    smtp_host: smtpHost,
    smtp_port: smtpPort,
    user,
    password,
    from_email: fromEmail,
    sender_name: senderName,
    to_email: toEmail,
    signature,
  });
  return NextResponse.json(result);
}

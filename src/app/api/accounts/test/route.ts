import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth';
import { checkImap, checkSmtp, IMAP_PORTS, SMTP_PORTS } from '@/lib/mail-test';

export const maxDuration = 40;

const HOST_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

/** Đăng nhập thử SMTP và IMAP với thông tin trong form, chưa lưu gì vào database. */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 });
  }
  const smtpHost = String(body.smtp_host || '').trim().toLowerCase();
  const imapHost = String(body.imap_host || '').trim().toLowerCase();
  const smtpPort = Number(body.smtp_port) || 587;
  const imapPort = Number(body.imap_port) || 993;
  const user = String(body.smtp_user || body.email || '').trim();
  const password = String(body.smtp_password || '');

  if (!HOST_RE.test(smtpHost)) return NextResponse.json({ error: 'Địa chỉ máy chủ gửi (SMTP) không hợp lệ' }, { status: 400 });
  if (imapHost && !HOST_RE.test(imapHost)) {
    return NextResponse.json({ error: 'Địa chỉ máy chủ nhận (IMAP) không hợp lệ' }, { status: 400 });
  }
  if (!SMTP_PORTS.includes(smtpPort)) {
    return NextResponse.json({ error: `Cổng SMTP chỉ nhận ${SMTP_PORTS.join(', ')}` }, { status: 400 });
  }
  if (imapHost && !IMAP_PORTS.includes(imapPort)) {
    return NextResponse.json({ error: `Cổng IMAP chỉ nhận ${IMAP_PORTS.join(', ')}` }, { status: 400 });
  }
  if (!user || !password) return NextResponse.json({ error: 'Cần nhập tên đăng nhập và mật khẩu' }, { status: 400 });

  const cfg = { smtp_host: smtpHost, smtp_port: smtpPort, imap_host: imapHost || null, imap_port: imapPort, user, password };
  const [smtp, imap] = await Promise.all([
    checkSmtp(cfg),
    imapHost ? checkImap(cfg) : Promise.resolve({ ok: false, error: 'Không có IMAP: hệ thống sẽ không nhận được thư trả lời' }),
  ]);
  return NextResponse.json({ smtp, imap });
}

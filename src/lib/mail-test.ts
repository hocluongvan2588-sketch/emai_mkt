import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';

/** Cổng email thông dụng. Chỉ cho kiểm tra các cổng này để API không bị dùng dò máy khác. */
export const SMTP_PORTS = [25, 465, 587, 2525];
export const IMAP_PORTS = [143, 993];

export interface MailboxConfig {
  smtp_host: string;
  smtp_port: number;
  imap_host?: string | null;
  imap_port?: number | null;
  user: string;
  password: string;
}

export interface CheckResult {
  ok: boolean;
  error?: string;
}

/** Máy chủ Zoho (mọi trung tâm dữ liệu: zoho.com, zoho.eu, zoho.in...). */
export function isZohoHost(host?: string | null): boolean {
  return !!host && /(^|\.)zoho\.[a-z.]+$/i.test(host.trim());
}

/**
 * Zoho gói miễn phí (Forever Free) khóa IMAP/POP: SMTP vẫn gửi được nhưng
 * đăng nhập IMAP luôn bị từ chối, app cũ báo chung chung "sai mật khẩu" gây
 * hiểu lầm. Trả về câu hướng dẫn đúng cách khắc phục thay vì lỗi chung.
 */
export const ZOHO_IMAP_AUTH_ERROR =
  'Zoho từ chối đăng nhập IMAP. Gói Zoho miễn phí không hỗ trợ IMAP (chỉ dùng webmail) nên không nhận được thư trả lời qua hệ thống. ' +
  'Cần nâng cấp lên Zoho Mail Lite (~$1/user/tháng), rồi vào Zoho Settings → Mail Accounts → IMAP Access để bật. ' +
  'Nếu tài khoản bật xác minh 2 bước, dùng Application-Specific Password thay vì mật khẩu thường.';

/** Đổi lỗi kỹ thuật thường gặp sang câu dễ hiểu. */
export function explainMailError(err: unknown): string {
  const e = err as { code?: string; responseCode?: number; message?: string; authenticationFailed?: boolean };
  const msg = e?.message || String(err);
  if (e?.code === 'EAUTH' || e?.responseCode === 535 || e?.authenticationFailed || /auth|login|password|credential/i.test(msg)) {
    return 'Sai tên đăng nhập hoặc mật khẩu';
  }
  if (e?.code === 'ENOTFOUND' || /ENOTFOUND|getaddrinfo/i.test(msg)) return 'Không tìm thấy máy chủ, kiểm tra lại địa chỉ máy chủ';
  if (e?.code === 'ECONNREFUSED' || /ECONNREFUSED/.test(msg)) return 'Máy chủ từ chối kết nối ở cổng này';
  if (e?.code === 'ETIMEDOUT' || /timeout|ETIMEDOUT/i.test(msg)) return 'Hết thời gian chờ, cổng có thể bị chặn hoặc sai';
  if (/certificate|SSL|TLS|wrong version/i.test(msg)) return `Lỗi mã hóa SSL/TLS, thử đổi cổng (465 hoặc 587): ${msg}`;
  return msg;
}

export async function checkSmtp(cfg: MailboxConfig): Promise<CheckResult> {
  const transporter = nodemailer.createTransport({
    host: cfg.smtp_host,
    port: cfg.smtp_port,
    secure: cfg.smtp_port === 465,
    auth: { user: cfg.user, pass: cfg.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  try {
    await transporter.verify();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: explainMailError(err) };
  } finally {
    transporter.close();
  }
}

export interface TestSendInput extends MailboxConfig {
  from_email: string;
  sender_name?: string | null;
  to_email: string;
  signature?: string | null;
}

export interface TestSendResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

export async function sendTestMail(cfg: TestSendInput): Promise<TestSendResult> {
  const cleanName = (cfg.sender_name || '').replace(/["\\\r\n]/g, '').trim();
  const from = cleanName ? `"${cleanName}" <${cfg.from_email}>` : cfg.from_email;
  const sig = (cfg.signature || '').trim();
  const nowStr = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });

  const lines = [
    'Đây là email kiểm tra cấu hình gửi thư từ hệ thống Vexim Mail Engine.',
    '',
    `Hộp thư gửi: ${cfg.from_email}`,
    `Máy chủ SMTP: ${cfg.smtp_host}:${cfg.smtp_port}`,
    `Thời gian gửi: ${nowStr} (GMT+7)`,
    '',
    'Nếu bạn nhận được thư này, kết nối SMTP đã hoạt động bình thường.',
  ];
  if (sig) {
    lines.push('', '--', sig);
  }

  const transporter = nodemailer.createTransport({
    host: cfg.smtp_host,
    port: cfg.smtp_port,
    secure: cfg.smtp_port === 465,
    auth: { user: cfg.user, pass: cfg.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  try {
    const info = await transporter.sendMail({
      from,
      to: cfg.to_email,
      subject: `[Vexim Mail Test] Kiểm tra gửi từ ${cfg.from_email}`,
      text: lines.join('\n'),
    });
    return { ok: true, messageId: info.messageId || undefined };
  } catch (err) {
    return { ok: false, error: explainMailError(err) };
  } finally {
    transporter.close();
  }
}

export async function checkImap(cfg: MailboxConfig): Promise<CheckResult> {
  if (!cfg.imap_host) return { ok: false, error: 'Chưa nhập máy chủ nhận thư (IMAP)' };
  const port = cfg.imap_port || 993;
  const client = new ImapFlow({
    host: cfg.imap_host,
    port,
    secure: port === 993,
    auth: { user: cfg.user, pass: cfg.password },
    logger: false,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  // Lỗi mạng phát sinh sau khi kết nối không được làm sập tiến trình
  client.on('error', () => {});
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX');
    lock.release();
    await client.logout();
    return { ok: true };
  } catch (err) {
    client.close();
    const e = err as { code?: string; responseCode?: number; message?: string; authenticationFailed?: boolean };
    const msg = e?.message || String(err);
    const isAuth =
      e?.code === 'EAUTH' ||
      e?.responseCode === 535 ||
      e?.authenticationFailed ||
      /auth|login|password|credential/i.test(msg);
    // Zoho gói miễn phí từ chối đăng nhập IMAP dù mật khẩu đúng (SMTP vẫn chạy)
    if (isAuth && isZohoHost(cfg.imap_host)) {
      return { ok: false, error: ZOHO_IMAP_AUTH_ERROR };
    }
    return { ok: false, error: explainMailError(err) };
  }
}

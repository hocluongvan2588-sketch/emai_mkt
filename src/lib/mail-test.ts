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
    return { ok: false, error: explainMailError(err) };
  }
}

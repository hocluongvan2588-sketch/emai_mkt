import crypto from 'crypto';
import nodemailer from 'nodemailer';
import type { NextRequest } from 'next/server';
import { decryptSecret } from '@/lib/crypto';

export interface SmtpAccount {
  email: string;
  sender_name: string;
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_user: string | null;
  smtp_pass_encrypted: string | null;
}

export function createSmtpTransport(account: SmtpAccount) {
  if (!account.smtp_host || !account.smtp_pass_encrypted) {
    throw new Error('Hộp thư chưa cấu hình SMTP');
  }
  return nodemailer.createTransport({
    host: account.smtp_host,
    port: account.smtp_port || 587,
    secure: account.smtp_port === 465,
    auth: { user: account.smtp_user || account.email, pass: decryptSecret(account.smtp_pass_encrypted) },
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
}

export function formatFrom(account: SmtpAccount): string {
  const name = (account.sender_name || '').replace(/["\\\r\n]/g, '').trim();
  return name ? `"${name}" <${account.email}>` : account.email;
}

export function isAuthError(err: unknown): boolean {
  const e = err as { code?: string; responseCode?: number; message?: string };
  return (
    e?.code === 'EAUTH' ||
    e?.responseCode === 535 ||
    /auth|535|invalid login|username and password/i.test(e?.message || '')
  );
}

export function stripReplyPrefix(subject: string): string {
  return subject.replace(/^\s*((re|fw|fwd|aw|tr)\s*:\s*)+/i, '').trim();
}

/** Cron được gọi kèm ?secret= hoặc header Authorization: Bearer. Không đặt CRON_SECRET thì mở. */
export function verifyCronSecret(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const given =
    req.nextUrl.searchParams.get('secret') || req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

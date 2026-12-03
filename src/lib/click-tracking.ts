import crypto from 'crypto';
import { getAuthSecret } from '@/lib/session-token';

/**
 * Link riêng cho từng khách trong chiến dịch: /r/<token>. Khi khách bấm, hệ thống ghi lại
 * rồi chuyển sang trang sàn. Token chứa id dòng campaign_leads, thời điểm tạo link
 * và chữ ký HMAC, nên không đoán hay sửa được link của người khác.
 */

export { DEFAULT_CTA_TEXT, DEFAULT_CTA_URL, normalizeCtaUrl, withUtm } from '@/lib/cta';

/**
 * Máy quét bảo mật của Outlook, Mimecast... thường mở link ngay khi thư vừa tới.
 * Lượt mở trong khoảng này sau khi tạo link không được tính là khách bấm.
 */
export const SCANNER_GRACE_SECONDS = 60;

function sign(payload: string): string {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(`click:${payload}`)
    .digest('base64url')
    .slice(0, 16);
}

export function createClickToken(campaignLeadId: string, issuedAt = Date.now()): string {
  const payload = `${campaignLeadId}.${Math.floor(issuedAt / 1000).toString(36)}`;
  return `${Buffer.from(payload).toString('base64url')}.${sign(payload)}`;
}

export function readClickToken(token: string): { campaignLeadId: string; issuedAt: number } | null {
  const [encoded, sig] = (token || '').split('.');
  if (!encoded || !sig) return null;
  let payload: string;
  try {
    payload = Buffer.from(encoded, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  const [id, ts] = payload.split('.');
  if (!/^[0-9a-f-]{36}$/i.test(id || '')) return null;
  const seconds = parseInt(ts || '', 36);
  if (!Number.isFinite(seconds)) return null;
  return { campaignLeadId: id, issuedAt: seconds * 1000 };
}

export function trackedLinkUrl(baseUrl: string, campaignLeadId: string): string {
  return `${baseUrl}/r/${createClickToken(campaignLeadId)}`;
}

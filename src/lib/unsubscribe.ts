import crypto from 'crypto';
import { getAuthSecret } from '@/lib/session-token';
import { query } from '@/lib/db';

/**
 * Link hủy nhận chứa id khách hàng và chữ ký HMAC, nên không đoán được link của người khác
 * và không cần lưu thêm gì trong database.
 */
function sign(leadId: string): string {
  return crypto
    .createHmac('sha256', getAuthSecret())
    .update(`unsubscribe:${leadId}`)
    .digest('base64url')
    .slice(0, 22);
}

export function createUnsubscribeToken(leadId: string): string {
  return `${Buffer.from(leadId).toString('base64url')}.${sign(leadId)}`;
}

export function readUnsubscribeToken(token: string): string | null {
  const [idPart, sig] = (token || '').split('.');
  if (!idPart || !sig) return null;
  let leadId: string;
  try {
    leadId = Buffer.from(idPart, 'base64url').toString('utf8');
  } catch {
    return null;
  }
  const expected = Buffer.from(sign(leadId));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  return /^[0-9a-f-]{36}$/i.test(leadId) ? leadId : null;
}

/** Địa chỉ gốc của ứng dụng để dựng link trong email. */
export function getAppBaseUrl(fallbackOrigin?: string): string {
  const fromEnv =
    process.env.APP_BASE_URL ||
    (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  return (fromEnv || fallbackOrigin || 'http://localhost:3000').replace(/\/+$/, '');
}

export function unsubscribeUrl(baseUrl: string, leadId: string): string {
  return `${baseUrl}/u/${createUnsubscribeToken(leadId)}`;
}

/** Endpoint một chạm (RFC 8058) cho header List-Unsubscribe. */
export function oneClickUnsubscribeUrl(baseUrl: string, leadId: string): string {
  return `${baseUrl}/api/unsubscribe?t=${encodeURIComponent(createUnsubscribeToken(leadId))}`;
}

/**
 * Chân email theo yêu cầu của luật chống thư rác (CAN-SPAM, Nghị định 91/2020):
 * địa chỉ bưu chính của người gửi và cách từ chối nhận thư. Tiếng Anh cho Buyer, tiếng Việt cho Supplier.
 */
export function buildFooter(
  role: string | null | undefined,
  unsubUrl: string
): { text: string; html: string } {
  const address = (process.env.COMPANY_POSTAL_ADDRESS || '').trim();
  const vi = role === 'supplier';
  const line = vi
    ? 'Nếu không muốn nhận thêm email từ chúng tôi, bấm vào đây để hủy nhận:'
    : 'If you would prefer not to receive further emails from us, unsubscribe here:';
  const text = ['', '--', address, `${line} ${unsubUrl}`].filter((l, i) => i < 2 || l).join('\n');
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const html =
    `<br/><br/><div style="font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:8px;margin-top:16px">` +
    (address ? `${esc(address)}<br/>` : '') +
    `${vi ? 'Không muốn nhận thêm email?' : 'Prefer not to receive these emails?'} ` +
    `<a href="${esc(unsubUrl)}" style="color:#64748b">${vi ? 'Hủy nhận' : 'Unsubscribe'}</a></div>`;
  return { text, html };
}

/** Đánh dấu khách hủy nhận và dừng mọi chuỗi email đang chạy cho khách đó. */
export async function unsubscribeLead(leadId: string): Promise<boolean> {
  const rows = await query<{ id: string }>(
    "UPDATE public.leads SET status = 'unsubscribed' WHERE id = $1 RETURNING id",
    [leadId]
  );
  if (rows.length === 0) return false;
  await query(
    `UPDATE public.campaign_leads SET is_completed = true, stopped_reason = 'unsubscribed'
     WHERE lead_id = $1 AND is_completed = false`,
    [leadId]
  );
  return true;
}

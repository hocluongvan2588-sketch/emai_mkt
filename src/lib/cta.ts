/** Nút bấm trong email chiến dịch. Dùng được cả trên trình duyệt và máy chủ. */

export const DEFAULT_CTA_URL = 'https://veximtrade.com';
export const DEFAULT_CTA_TEXT = 'View suppliers on Vexim Trade';

/** Chỉ nhận địa chỉ http(s) hợp lệ; thiếu giao thức thì thêm https://. */
export function normalizeCtaUrl(value: unknown): string | null {
  let raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/** Gắn tham số UTM để trang sàn biết khách đến từ chiến dịch nào. */
export function withUtm(url: string, campaignId: string): string {
  try {
    const u = new URL(url);
    if (!u.searchParams.has('utm_source')) u.searchParams.set('utm_source', 'vexim_mail');
    if (!u.searchParams.has('utm_medium')) u.searchParams.set('utm_medium', 'email');
    if (!u.searchParams.has('utm_campaign')) u.searchParams.set('utm_campaign', campaignId.slice(0, 8));
    return u.toString();
  } catch {
    return url;
  }
}

import type { ParsedMail } from 'mailparser';

/** Chuẩn hóa Message-ID về dạng <...> để so khớp với giá trị đã lưu khi gửi. */
export function normalizeMessageId(id: string): string | null {
  const trimmed = id.trim();
  if (!trimmed) return null;
  const inner = trimmed.replace(/^<|>$/g, '').trim();
  if (!inner.includes('@') || /\s/.test(inner)) return null;
  return `<${inner}>`;
}

function headerList(value: string | string[] | undefined): string[] {
  if (!value) return [];
  const list = Array.isArray(value) ? value : [value];
  return list.flatMap((v) => v.match(/<[^<>\s]+>/g) || (v.includes('@') ? [v] : []));
}

/** Message-ID mà thư này trả lời: In-Reply-To trước, sau đó tới References (mới nhất trước). */
export function referencedIds(parsed: ParsedMail): string[] {
  const ids = [...headerList(parsed.inReplyTo), ...headerList(parsed.references).reverse()];
  return [...new Set(ids.map(normalizeMessageId).filter((x): x is string => Boolean(x)))];
}

const BOUNCE_SENDER = /^(mailer-daemon|postmaster|mail-daemon|mailerdaemon)@/i;
const BOUNCE_SUBJECT =
  /(undeliverable|undelivered mail|delivery status notification|delivery has failed|mail delivery (failed|failure|subsystem)|failure notice|returned mail|delivery failure|message not delivered|không gửi được)/i;

export function isBounce(parsed: ParsedMail, raw: string): boolean {
  const from = parsed.from?.value?.[0]?.address || '';
  if (BOUNCE_SENDER.test(from)) return true;
  // Báo cáo chuẩn DSN (RFC 3464); tham số report-type có thể nằm ở dòng gập tiếp theo
  if (/^content-type:\s*multipart\/report;[\s\S]{0,200}?report-type="?delivery-status/im.test(raw)) return true;
  return BOUNCE_SUBJECT.test(parsed.subject || '') && /\b5\.\d\.\d{1,3}\b|\b55\d\b/.test(raw);
}

/** Lỗi tạm thời (4.x.x, đang thử lại) thì không đánh dấu khách là lỗi mail. */
export function isPermanentBounce(raw: string): boolean {
  const statuses = [...raw.matchAll(/^Status:\s*([245])\.\d{1,3}\.\d{1,3}/gim)].map((m) => m[1]);
  if (statuses.length === 0) return true; // không có báo cáo chuẩn: coi là lỗi hẳn
  return statuses.includes('5');
}

/** Địa chỉ không nhận được, đọc từ báo cáo DSN. */
export function bouncedRecipients(raw: string): string[] {
  const found = [...raw.matchAll(/^(?:Final|Original)-Recipient:\s*rfc822;\s*<?([^\s<>;]+@[^\s<>;]+)>?/gim)].map((m) =>
    m[1].toLowerCase()
  );
  return [...new Set(found)];
}

/** Message-ID của thư gốc nằm trong phần đính kèm của thư báo lỗi. */
export function embeddedMessageIds(raw: string): string[] {
  const ids = [...raw.matchAll(/^Message-ID:\s*(<[^<>\s]+>)/gim)].map((m) => normalizeMessageId(m[1]));
  return [...new Set(ids.filter((x): x is string => Boolean(x)))];
}

const AUTO_SUBJECT =
  /^(auto(matic)?[ -]?(reply|response)|out of (the )?office|abwesenheit|absence|vắng mặt|trả lời tự động|thư trả lời tự động)/i;

/** Thư tự động (vắng mặt, trả lời tự động): lưu lại nhưng không dừng chuỗi email. */
export function isAutoReply(parsed: ParsedMail): boolean {
  const h = parsed.headers;
  const autoSubmitted = String(h.get('auto-submitted') || '').toLowerCase();
  if (autoSubmitted && autoSubmitted !== 'no') return true;
  if (h.has('x-autoreply') || h.has('x-autorespond')) return true;
  const precedence = String(h.get('precedence') || '').toLowerCase();
  if (['auto_reply', 'bulk', 'junk', 'list'].includes(precedence)) return true;
  return AUTO_SUBJECT.test((parsed.subject || '').replace(/^\s*(re|aw|tr)\s*:\s*/i, ''));
}

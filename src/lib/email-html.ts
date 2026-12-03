/**
 * Dựng email chiến dịch. Hai kiểu:
 * - Chữ thường: chỉ có bản text.
 * - Chữ + nút bấm: bản HTML gọn (chữ là chính, một nút, không ảnh) kèm bản text cho
 *   trình đọc thư không hiện HTML. Bố cục này đã được gửi thử và vào hộp thư chính.
 */

export interface EmailCta {
  text: string;
  url: string;
}

export interface EmailFooter {
  /** Phần chân dạng chữ, đã có dòng "--" phía trước */
  text: string;
  /** Nội dung chân dạng HTML (địa chỉ, link hủy nhận), chưa bọc khung */
  html: string;
}

const FONT = 'Arial,Helvetica,sans-serif';

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Chữ thường -> các đoạn <p>, giữ xuống dòng, tự gắn link cho địa chỉ http(s). */
export function textToHtml(text: string): string {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((para) => {
      const inner = escapeHtml(para.trim())
        .replace(
          /https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"]/g,
          (url) => `<a href="${url}" style="color:#2563eb;">${url}</a>`
        )
        .replace(/\n/g, '<br>');
      return `<p style="margin:0 0 16px 0;">${inner}</p>`;
    })
    .join('');
}

/** Chữ ký: dòng đầu in đậm (họ tên), các dòng sau màu xám. */
export function signatureToHtml(signature: string): string {
  const lines = signature
    .trim()
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  return lines
    .map((line, i) => {
      const inner = escapeHtml(line).replace(
        /\b((?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?:\/[^\s<]*)?)/gi,
        (m) => {
          if (m.includes('@')) return m;
          const href = /^https?:\/\//i.test(m) ? m : `https://${m}`;
          return `<a href="${href}" style="color:#2563eb;text-decoration:none;">${m}</a>`;
        }
      );
      return i === 0
        ? `<p style="margin:0;font-weight:bold;color:#1e293b;">${inner}</p>`
        : `<p style="margin:0;color:#475569;">${inner}</p>`;
    })
    .join('');
}

/** Bản chữ: nội dung + link nút bấm + chữ ký + chân email. */
export function buildEmailText(opts: {
  body: string;
  cta?: EmailCta | null;
  signature?: string;
  footer: EmailFooter;
}): string {
  const parts = [opts.body.trim()];
  if (opts.cta) parts.push(`${opts.cta.text}: ${opts.cta.url}`);
  if (opts.signature?.trim()) parts.push(opts.signature.trim());
  return parts.join('\n\n') + opts.footer.text;
}

/** Bản HTML kiểu "chữ + nút bấm". */
export function buildEmailHtml(opts: {
  subject: string;
  body: string;
  cta?: EmailCta | null;
  signature?: string;
  brand?: string;
  footer: EmailFooter;
}): string {
  const brand = (opts.brand || '').trim();
  const sig = opts.signature?.trim() ? signatureToHtml(opts.signature) : '';
  const button = opts.cta
    ? `<tr><td style="padding:6px 32px 24px 32px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="center" bgcolor="#2563eb" style="border-radius:6px;">
<a href="${escapeHtml(opts.cta.url)}" target="_blank" style="display:inline-block;padding:12px 22px;font-family:${FONT};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:6px;">${escapeHtml(opts.cta.text)}</a>
</td></tr></table>
</td></tr>`
    : '';

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<title>${escapeHtml(opts.subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f6f8;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f4f6f8;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e3e8ee;border-radius:8px;">
${
  brand
    ? `<tr><td style="padding:22px 32px 0 32px;font-family:${FONT};">
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="6" style="background-color:#2563eb;border-radius:2px;font-size:1px;line-height:1px;">&nbsp;</td>
<td style="padding-left:10px;font-size:15px;font-weight:bold;letter-spacing:0.5px;color:#0f172a;">${escapeHtml(brand.toUpperCase())}</td>
</tr></table>
</td></tr>`
    : ''
}
<tr><td style="padding:22px 32px 6px 32px;font-family:${FONT};font-size:15px;line-height:24px;color:#1e293b;">
${textToHtml(opts.body)}
</td></tr>
${button}
${
  sig
    ? `<tr><td style="padding:0 32px 28px 32px;font-family:${FONT};font-size:14px;line-height:21px;">${sig}</td></tr>`
    : '<tr><td style="padding:0 0 8px 0;"></td></tr>'
}
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">
<tr><td style="padding:16px 32px;font-family:${FONT};font-size:12px;line-height:18px;color:#64748b;text-align:center;">${opts.footer.html}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

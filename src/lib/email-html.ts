/**
 * Dựng email chiến dịch. Hai kiểu:
 * - Chữ thường: chỉ có bản text.
 * - Chữ + nút bấm: bản HTML gọn (chữ là chính, một nút, không ảnh, hỗ trợ đậm/nghiêng/danh sách)
 *   kèm bản text cho trình đọc thư không hiện HTML.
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

function formatInlineHtml(rawLine: string): string {
  let out = escapeHtml(rawLine);
  // **in đậm**
  out = out.replace(/\*\*([^\n*]+?)\*\*/g, '<strong>$1</strong>');
  // *in nghiêng* (tránh nhầm phép nhân 2*3 hoặc dấu * đứng rời)
  out = out.replace(/(^|[^\w*])\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*(?!\w|\*)/g, '$1<em>$2</em>');
  // Tự gắn link cho địa chỉ http(s)
  out = out.replace(
    /https?:\/\/[^\s<*]+[^\s<.,;:!?)\]'"]/g,
    (url) => `<a href="${url}" style="color:#2563eb;">${url}</a>`
  );
  return out;
}

export function stripInlineFormatting(text: string): string {
  return text
    .replace(/\*\*([^\n*]+?)\*\*/g, '$1')
    .replace(/(^|[^\w*])\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*(?!\w|\*)/g, '$1$2');
}

/** Chữ thường + markdown nhẹ (**đậm**, *nghiêng*, - / 1. danh sách) -> HTML sạch cho email. */
export function textToHtml(text: string): string {
  const blocks = text.replace(/\r\n/g, '\n').trim().split(/\n\s*\n/);
  const htmlParts: string[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trimEnd());
    let i = 0;
    while (i < lines.length) {
      const line = lines[i].trim();
      if (!line) {
        i++;
        continue;
      }

      if (/^[-*]\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          const content = lines[i].trim().replace(/^[-*]\s+/, '');
          items.push(`<li style="margin:0 0 6px 0;">${formatInlineHtml(content)}</li>`);
          i++;
        }
        htmlParts.push(`<ul style="margin:0 0 16px 0;padding-left:20px;">${items.join('')}</ul>`);
        continue;
      }

      if (/^\d+\.\s+/.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          const content = lines[i].trim().replace(/^\d+\.\s+/, '');
          items.push(`<li style="margin:0 0 6px 0;">${formatInlineHtml(content)}</li>`);
          i++;
        }
        htmlParts.push(`<ol style="margin:0 0 16px 0;padding-left:20px;">${items.join('')}</ol>`);
        continue;
      }

      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^[-*]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim())
      ) {
        paraLines.push(formatInlineHtml(lines[i].trim()));
        i++;
      }
      if (paraLines.length > 0) {
        htmlParts.push(`<p style="margin:0 0 16px 0;">${paraLines.join('<br>')}</p>`);
      }
    }
  }

  return htmlParts.join('');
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
  const parts = [stripInlineFormatting(opts.body.trim())];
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

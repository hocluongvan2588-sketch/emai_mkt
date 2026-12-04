/**
 * Dựng email chiến dịch. Hai kiểu:
 * - Chữ thường: chỉ có bản text.
 * - Chữ + nút bấm: bản HTML gọn (chữ là chính, một nút, không ảnh, hỗ trợ đậm/nghiêng/danh sách)
 *   kèm bản text cho trình đọc thư không hiện HTML.
 *
 * Đầu vào `body` có thể là text/markdown nhẹ (**đậm**, *nghiêng*, - / 1. danh sách)
 * hoặc HTML sạch từ trình soạn thảo (<p>, <br>, <strong>, <em>, <ul>, <ol>, <li>).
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
const RICH_HTML_TAG_RE = /<\/?(?:p|div|br|strong|b|em|i|ul|ol|li)\b[^>]*>/i;

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function linkifyPlainSegment(escapedText: string): string {
  return escapedText.replace(
    /https?:\/\/[^\s<*]+[^\s<.,;:!?)\]'"]/g,
    (url) => `<a href="${url}" style="color:#2563eb;">${url}</a>`
  );
}

function formatInlineHtml(rawLine: string): string {
  let out = escapeHtml(rawLine);
  // ***đậm + nghiêng***
  out = out.replace(/\*\*\*([^\n*]+?)\*\*\*/g, '<strong><em>$1</em></strong>');
  // **in đậm**
  out = out.replace(/\*\*([^\n*]+?)\*\*/g, '<strong>$1</strong>');
  // *in nghiêng* (tránh nhầm phép nhân 2*3 hoặc dấu * đứng rời)
  out = out.replace(/(^|[^\w*])\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*(?!\w|\*)/g, '$1<em>$2</em>');
  // Tự gắn link cho địa chỉ http(s)
  out = linkifyPlainSegment(out);
  return out;
}

/** Chuyển HTML sạch từ trình soạn thảo thành văn bản thuần dễ đọc (giữ xuống dòng và danh sách). */
export function htmlToPlainText(htmlOrText: string): string {
  if (!htmlOrText) return '';
  if (!RICH_HTML_TAG_RE.test(htmlOrText)) {
    return htmlOrText;
  }

  let out = htmlOrText.replace(/\r\n/g, '\n');

  // Chuyển <ol>...</ol> thành 1. 2. 3.
  out = out.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner: string) => {
    let idx = 0;
    const items = inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (__, li: string) => {
      idx++;
      const clean = li.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim();
      return `${idx}. ${clean}\n`;
    });
    return `\n${items}\n`;
  });

  // Chuyển <ul>...</ul> thành - ...
  out = out.replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner: string) => {
    const items = inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (__, li: string) => {
      const clean = li.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').trim();
      return `- ${clean}\n`;
    });
    return `\n${items}\n`;
  });

  out = out
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(?:p|div|li)>/gi, '\n\n')
    .replace(/<[^>]+>/g, '');

  out = decodeBasicEntities(out);
  out = out.replace(/\u00a0/g, ' ');
  out = out.replace(/\n{3,}/g, '\n\n').trim();
  return out;
}

export function stripInlineFormatting(text: string): string {
  const plain = htmlToPlainText(text);
  return plain
    .replace(/\*\*\*([^\n*]+?)\*\*\*/g, '$1')
    .replace(/\*\*([^\n*]+?)\*\*/g, '$1')
    .replace(/(^|[^\w*])\*([^\s*\n](?:[^*\n]*?[^\s*\n])?)\*(?!\w|\*)/g, '$1$2');
}

/**
 * Chuẩn hóa HTML từ trình soạn thảo rich-text: chỉ giữ các thẻ an toàn
 * (<p>, <br>, <strong>, <em>, <ul>, <ol>, <li>) và gắn style email gọn.
 */
function sanitizeRichHtmlToEmailHtml(rawHtml: string): string {
  let html = rawHtml.replace(/\r\n/g, '\n').trim();

  // Loại bỏ script/style nếu vô tình lọt vào
  html = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '');

  // Chuẩn hóa thẻ <b> -> <strong>, <i> -> <em>, <div> -> <p>
  html = html
    .replace(/<b\b[^>]*>/gi, '<strong>')
    .replace(/<\/b>/gi, '</strong>')
    .replace(/<i\b[^>]*>/gi, '<em>')
    .replace(/<\/i>/gi, '</em>')
    .replace(/<div\b[^>]*>/gi, '<p>')
    .replace(/<\/div>/gi, '</p>');

  // Gỡ toàn bộ thẻ không thuộc whitelist nhưng giữ nội dung bên trong
  html = html.replace(/<\/?([a-z0-9-]+)\b[^>]*>/gi, (full, tag: string) => {
    const t = tag.toLowerCase();
    if (!['p', 'br', 'strong', 'em', 'ul', 'ol', 'li'].includes(t)) return '';
    if (t === 'br') return '<br>';
    if (full.startsWith('</')) return `</${t}>`;
    if (t === 'p') return '<p style="margin:0 0 16px 0;">';
    if (t === 'ul') return '<ul style="margin:0 0 16px 0;padding-left:20px;">';
    if (t === 'ol') return '<ol style="margin:0 0 16px 0;padding-left:20px;">';
    if (t === 'li') return '<li style="margin:0 0 6px 0;">';
    return `<${t}>`;
  });

  // Bỏ các đoạn <p> hoàn toàn trống ở đầu/cuối nếu chỉ có <br>
  html = html.replace(/^(?:<p[^>]*>\s*(?:<br>)?\s*<\/p>\s*)+|(?:<p[^>]*>\s*(?:<br>)?\s*<\/p>\s*)+$/gi, '');

  // Tự gắn link cho URL trần nằm ngoài thẻ HTML
  html = html.replace(/(<[^>]+>)|([^<]+)/g, (_, tag: string, textPart: string) => {
    if (tag) return tag;
    return linkifyPlainSegment(textPart);
  });

  // Nếu có text trần nằm ngoài <p>/<ul>/<ol>, tách phần text trần đầu tiên (hoặc toàn bộ nếu không có block tag) vào <p>
  if (!/^<(?:p|ul|ol)\b/i.test(html)) {
    const firstBlockIdx = html.search(/<(?:p|ul|ol)\b/i);
    if (firstBlockIdx === -1) {
      html = `<p style="margin:0 0 16px 0;">${html}</p>`;
    } else {
      const leading = html.slice(0, firstBlockIdx).replace(/(?:<br>\s*)+$/i, '').trim();
      const rest = html.slice(firstBlockIdx);
      html = leading ? `<p style="margin:0 0 16px 0;">${leading}</p>${rest}` : rest;
    }
  }

  return html;
}

/** Chữ thường + markdown nhẹ (**đậm**, *nghiêng*, - / 1. danh sách) hoặc HTML sạch -> HTML cho email. */
export function textToHtml(text: string): string {
  if (!text || !text.trim()) return '';
  if (RICH_HTML_TAG_RE.test(text)) {
    return sanitizeRichHtmlToEmailHtml(text);
  }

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

'use client';

import { useMemo } from 'react';
import { buildEmailHtml, buildEmailText } from '@/lib/email-html';
import { parseTemplate, type LeadTemplateData } from '@/lib/spintax';

const SAMPLE_LINK = 'https://emaimkt.veximglobal.com/r/link-rieng-cua-khach';

/**
 * Xem trước email mở đầu đúng như khách nhận, cập nhật theo nội dung đang soạn.
 * Link trong bản xem trước là link mẫu; khi gửi, mỗi khách nhận một link riêng.
 */
export function EmailPreview({
  subject,
  body,
  withButton,
  ctaText,
  signature,
  lead,
  senderName,
  senderEmail,
}: {
  subject: string;
  body: string;
  withButton: boolean;
  ctaText: string;
  signature: string;
  lead: LeadTemplateData;
  senderName: string;
  senderEmail: string;
}) {
  const en = lead.role_type !== 'supplier';
  const preview = useMemo(() => {
    const vars = { link_san: SAMPLE_LINK, Link_San: SAMPLE_LINK };
    const subj = parseTemplate(subject, lead, vars);
    const text = parseTemplate(body, lead, vars);
    const footer = {
      text: `\n--\nVexim Global, (địa chỉ công ty)\n${en ? 'Unsubscribe' : 'Hủy nhận'}: ...`,
      html: `Vexim Global, (địa chỉ công ty)<br>${
        en ? 'Prefer not to receive these emails?' : 'Không muốn nhận thêm email?'
      } <a href="#" style="color:#64748b;">${en ? 'Unsubscribe' : 'Hủy nhận'}</a>`,
    };
    const cta = withButton ? { text: ctaText || 'View', url: SAMPLE_LINK } : null;
    return {
      subject: subj,
      html: withButton
        ? buildEmailHtml({ subject: subj, body: text, cta, signature, brand: 'Vexim Global', footer })
        : null,
      text: buildEmailText({ body: text, cta, signature, footer }),
    };
  }, [subject, body, withButton, ctaText, signature, lead, en]);

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="space-y-0.5 border-b border-slate-100 bg-slate-50 px-3.5 py-2.5 text-xs">
        <div className="truncate text-slate-500">
          Từ: <span className="font-medium text-slate-700">{senderName}</span>{' '}
          {senderEmail && <span>&lt;{senderEmail}&gt;</span>}
        </div>
        <div className="truncate text-slate-500">
          Tới: <span className="font-medium text-slate-700">{lead.email || 'khach@congty.com'}</span>
        </div>
        <div className="truncate font-semibold text-slate-900">{preview.subject || '(chưa có tiêu đề)'}</div>
      </div>
      {preview.html ? (
        <iframe
          title="Xem trước email"
          srcDoc={preview.html}
          sandbox=""
          className="h-[520px] w-full bg-[#f4f6f8]"
        />
      ) : (
        <pre className="h-[520px] overflow-auto p-4 font-sans text-sm whitespace-pre-wrap text-slate-800">
          {preview.text}
        </pre>
      )}
    </div>
  );
}

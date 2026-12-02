import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { z } from 'zod';

const transactionalSchema = z.object({
  to: z.string().email(),
  subject: z.string().min(1),
  templateType: z.enum(['b2b_invite', 'rfq_notification', 'compliance_alert']),
  companyName: z.string().optional(),
  magicLink: z.string().url().optional(),
  rfqCode: z.string().optional(),
  html: z.string().optional(),
  text: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = transactionalSchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Dữ liệu gửi mail không hợp lệ', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { to, subject, templateType, companyName, magicLink, rfqCode, html, text } = parsed.data;
    const fromEmail = process.env.TRANSACTIONAL_FROM_EMAIL || 'Vexim B2B Platform <noreply@vexim.vn>';

    const finalHtml =
      html ||
      `<div style="font-family: Inter, Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; color: #0f172a;">
        <h2 style="color: #0f172a; margin-bottom: 12px;">${subject}</h2>
        <p>Xin chào ${companyName || 'Quý đối tác'},</p>
        ${
          templateType === 'b2b_invite' && magicLink
            ? `<p>Tài khoản sàn B2B Vexim của Quý đối tác đã sẵn sàng. Vui lòng nhấn vào nút bên dưới để kích hoạt:</p>
               <p style="margin: 24px 0;">
                 <a href="${magicLink}" style="background: #16a34a; color: #ffffff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600;">Kích hoạt tài khoản Sàn B2B</a>
               </p>`
            : `<p>Thông báo hệ thống Vexim ${rfqCode ? `(Mã RFQ: <strong>${rfqCode}</strong>)` : ''}.</p>`
        }
        <p style="color: #64748b; font-size: 13px; margin-top: 32px;">Trân trọng,<br/>Vexim Mail Engine</p>
      </div>`;

    const finalText = text || `${subject}\n\n${magicLink || ''}`;

    // 1. Prefer Resend if configured
    if (process.env.RESEND_API_KEY) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const { data, error } = await resend.emails.send({
        from: fromEmail,
        to,
        subject,
        html: finalHtml,
        text: finalText,
      });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      return NextResponse.json({ success: true, provider: 'resend', id: data?.id });
    }

    // 2. Fallback to AWS SES if configured
    if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
      const ses = new SESClient({
        region: process.env.AWS_REGION || 'ap-southeast-1',
      });
      const result = await ses.send(
        new SendEmailCommand({
          Source: fromEmail,
          Destination: { ToAddresses: [to] },
          Message: {
            Subject: { Data: subject, Charset: 'UTF-8' },
            Body: {
              Html: { Data: finalHtml, Charset: 'UTF-8' },
              Text: { Data: finalText, Charset: 'UTF-8' },
            },
          },
        })
      );
      return NextResponse.json({ success: true, provider: 'aws_ses', id: result.MessageId });
    }

    // 3. Sandbox/Mock mode when no provider key is set
    return NextResponse.json({
      success: true,
      provider: 'mock_sandbox',
      message: 'Đã mô phỏng gửi Transactional Email (chưa cấu hình RESEND_API_KEY hoặc AWS SES).',
      to,
      subject,
    });
  } catch (err) {
    console.error('Transactional email error:', err);
    return NextResponse.json(
      { error: 'Lỗi hệ thống khi gửi Transactional Email' },
      { status: 500 }
    );
  }
}

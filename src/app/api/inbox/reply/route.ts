import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { decryptSecret } from '@/lib/crypto';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { threadId, sendingAccountId, toEmail, subject, bodyText, inReplyTo } = body;

    if (!toEmail || !bodyText) {
      return NextResponse.json(
        { error: 'Thiếu email người nhận hoặc nội dung phản hồi' },
        { status: 400 }
      );
    }

    const supabase = createSupabaseAdminClient();
    let sentVia = 'mock_sandbox';
    let messageIdHeader = `<vexim-${Date.now()}@vexim.vn>`;

    if (supabase && sendingAccountId) {
      const { data: account } = await supabase
        .from('sending_accounts')
        .select('*')
        .eq('id', sendingAccountId)
        .single();

      if (account && account.smtp_host && account.smtp_user && account.smtp_pass_encrypted) {
        const password = decryptSecret(account.smtp_pass_encrypted);
        const transporter = nodemailer.createTransport({
          host: account.smtp_host,
          port: account.smtp_port || 587,
          secure: account.smtp_port === 465,
          auth: {
            user: account.smtp_user,
            pass: password,
          },
        });

        const info = await transporter.sendMail({
          from: `"${account.sender_name}" <${account.email}>`,
          to: toEmail,
          subject: subject?.startsWith('Re:') ? subject : `Re: ${subject || ''}`,
          text: bodyText,
          inReplyTo: inReplyTo || undefined,
          references: inReplyTo ? [inReplyTo] : undefined,
        });

        sentVia = 'smtp';
        messageIdHeader = info.messageId || messageIdHeader;
      }

      if (threadId) {
        await supabase.from('email_messages').insert({
          thread_id: threadId,
          message_id_header: messageIdHeader,
          direction: 'outbound',
          body_text: bodyText,
          sent_at: new Date().toISOString(),
          status: 'sent',
        });

        await supabase
          .from('email_threads')
          .update({ last_message_at: new Date().toISOString(), is_read: true })
          .eq('id', threadId);
      }
    }

    return NextResponse.json({
      success: true,
      sentVia,
      messageIdHeader,
      sentAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error('Reply error:', err);
    return NextResponse.json(
      { error: 'Không thể gửi email phản hồi' },
      { status: 500 }
    );
  }
}

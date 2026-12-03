import { NextRequest, NextResponse } from 'next/server';
import { getPool } from '@/lib/db';
import { ensureRuntimeSchema } from '@/lib/schema';
import { requireUser } from '@/lib/auth';
import { isUuid } from '@/lib/campaign-leads';
import { createSmtpTransport, formatFrom, isAuthError, stripReplyPrefix, type SmtpAccount } from '@/lib/mailer';

export const maxDuration = 30;

/**
 * Gửi trả lời trong một hội thoại. Hộp thư gửi, người nhận và tiêu đề lấy từ hội thoại
 * trong database, phía giao diện chỉ gửi id hội thoại và nội dung.
 */
export async function POST(req: NextRequest) {
  const user = await requireUser();
  if (user instanceof NextResponse) return user;
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  await ensureRuntimeSchema();

  let threadId: unknown;
  let bodyText: unknown;
  try {
    ({ threadId, bodyText } = await req.json());
  } catch {
    return NextResponse.json({ error: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }
  if (!isUuid(threadId)) return NextResponse.json({ error: 'Chưa chọn hội thoại' }, { status: 400 });
  const text = typeof bodyText === 'string' ? bodyText.trim() : '';
  if (!text) return NextResponse.json({ error: 'Nội dung trả lời đang trống' }, { status: 400 });
  if (text.length > 50_000) return NextResponse.json({ error: 'Nội dung quá dài' }, { status: 400 });

  const threadRes = await pool.query<
    SmtpAccount & { signature: string | null; thread_id: string; subject: string; lead_email: string; lead_status: string; account_id: string; account_status: string }
  >(
    `SELECT t.id AS thread_id, t.subject, l.email AS lead_email, l.status AS lead_status,
            a.id AS account_id, a.status AS account_status, a.email, a.sender_name,
            a.smtp_host, a.smtp_port, a.smtp_user, a.smtp_pass_encrypted, a.signature
     FROM public.email_threads t
     JOIN public.leads l ON l.id = t.lead_id
     LEFT JOIN public.sending_accounts a ON a.id = t.sending_account_id
     WHERE t.id = $1`,
    [threadId]
  );
  const thread = threadRes.rows[0];
  if (!thread) return NextResponse.json({ error: 'Không tìm thấy hội thoại' }, { status: 404 });
  if (!thread.account_id) {
    return NextResponse.json({ error: 'Hộp thư gửi của hội thoại này đã bị xóa' }, { status: 400 });
  }
  if (!thread.smtp_host || !thread.smtp_pass_encrypted) {
    return NextResponse.json({ error: `Hộp thư ${thread.email} chưa cấu hình SMTP` }, { status: 400 });
  }
  if (thread.lead_status === 'unsubscribed') {
    return NextResponse.json({ error: 'Khách đã hủy nhận email, không gửi tiếp' }, { status: 400 });
  }

  const prev = await pool.query<{ message_id_header: string; direction: string }>(
    `SELECT message_id_header, direction FROM public.email_messages
     WHERE thread_id = $1 AND message_id_header IS NOT NULL
     ORDER BY sent_at ASC`,
    [threadId]
  );
  // Trả lời vào thư mới nhất của khách (nếu có), thư đó đứng cuối References
  const lastInbound = [...prev.rows].reverse().find((r) => r.direction === 'inbound')?.message_id_header;
  const inReplyTo = lastInbound ?? prev.rows[prev.rows.length - 1]?.message_id_header;
  const references = [
    ...prev.rows.map((r) => r.message_id_header).filter((id) => id !== inReplyTo),
    ...(inReplyTo ? [inReplyTo] : []),
  ].slice(-20);

  // Gắn chữ ký của hộp thư, trừ khi người trả lời đã tự gõ chữ ký vào cuối thư
  const signature = (thread.signature || '').trim();
  const fullText =
    signature && !text.endsWith(signature) ? `${text}\n\n${signature}` : text;

  let messageId: string | null = null;
  try {
    const info = await createSmtpTransport(thread).sendMail({
      from: formatFrom(thread),
      to: thread.lead_email,
      subject: `Re: ${stripReplyPrefix(thread.subject || '')}`,
      text: fullText,
      inReplyTo,
      references: references.length ? references : undefined,
    });
    messageId = info.messageId || null;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Reply send error:', message);
    await pool.query(
      `UPDATE public.sending_accounts
       SET last_error = $2, status = CASE WHEN $3 THEN 'error'::account_status ELSE status END
       WHERE id = $1`,
      [thread.account_id, message.slice(0, 500), isAuthError(err)]
    );
    return NextResponse.json(
      {
        error: isAuthError(err)
          ? `Máy chủ mail từ chối đăng nhập hộp thư ${thread.email}. Kiểm tra lại mật khẩu ứng dụng.`
          : `Không gửi được email: ${message}`,
      },
      { status: 502 }
    );
  }

  const msgRes = await pool.query(
    `INSERT INTO public.email_messages (thread_id, message_id_header, direction, body_text, sent_at, status)
     VALUES ($1, $2, 'outbound', $3, now(), 'sent')
     RETURNING id, thread_id, direction, body_text, sent_at, status`,
    [threadId, messageId, fullText]
  );
  await pool.query('UPDATE public.email_threads SET last_message_at = now(), is_read = true WHERE id = $1', [threadId]);
  await pool.query(
    'UPDATE public.sending_accounts SET sent_today = sent_today + 1, last_error = NULL WHERE id = $1',
    [thread.account_id]
  );

  return NextResponse.json({ success: true, message: msgRes.rows[0] });
}

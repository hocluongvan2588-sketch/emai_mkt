import { NextRequest, NextResponse } from 'next/server';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { isDatabaseConfigured, query } from '@/lib/db';
import { decryptSecret } from '@/lib/crypto';
import { verifyCronSecret } from '@/lib/mailer';
import { ensureRuntimeSchema } from '@/lib/schema';
import {
  bouncedRecipients,
  embeddedMessageIds,
  isAutoReply,
  isBounce,
  isPermanentBounce,
  normalizeMessageId,
  referencedIds,
} from '@/lib/inbound-mail';

export const maxDuration = 60;

const RUN_BUDGET_MS = 45_000;
/** Chỉ quét thư chưa đọc trong 14 ngày gần nhất, tối đa 100 thư mỗi hộp mỗi lượt. */
const LOOKBACK_DAYS = 14;
const MAX_PER_ACCOUNT = 100;

interface ThreadMatch {
  thread_id: string;
  lead_id: string;
}

/** Tìm hội thoại theo Message-ID của email mình đã gửi, chỉ trong hộp thư đang quét. */
async function findThreadByMessageIds(ids: string[], accountId: string): Promise<ThreadMatch | null> {
  if (ids.length === 0) return null;
  const rows = await query<ThreadMatch>(
    `SELECT t.id AS thread_id, t.lead_id
     FROM public.email_messages m
     JOIN public.email_threads t ON t.id = m.thread_id
     WHERE m.message_id_header = ANY($1::text[]) AND t.sending_account_id = $2
     ORDER BY m.sent_at DESC
     LIMIT 1`,
    [ids, accountId]
  );
  return rows[0] ?? null;
}

/** Dự phòng khi thư không mang Message-ID gốc: khớp đúng địa chỉ email của khách. */
async function findThreadByAddress(address: string, accountId: string): Promise<ThreadMatch | null> {
  if (!address) return null;
  const leads = await query<{ id: string }>('SELECT id FROM public.leads WHERE lower(email) = $1 LIMIT 1', [
    address,
  ]);
  const lead = leads[0];
  if (!lead) return null;
  const threads = await query<{ id: string }>(
    `SELECT id FROM public.email_threads WHERE lead_id = $1 AND sending_account_id = $2
     ORDER BY last_message_at DESC LIMIT 1`,
    [lead.id, accountId]
  );
  return threads[0] ? { thread_id: threads[0].id, lead_id: lead.id } : null;
}

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 });
  }

  const startedAt = Date.now();
  const outOfTime = () => Date.now() - startedAt > RUN_BUDGET_MS;
  const stats = { replies: 0, autoReplies: 0, bounces: 0, ignored: 0 };
  const accountErrors: { email: string; error: string }[] = [];

  try {
    await ensureRuntimeSchema();
    const accounts = await query<{
      id: string;
      email: string;
      imap_host: string;
      imap_port: number;
      smtp_user: string;
      smtp_pass_encrypted: string;
    }>(
      "SELECT id, email, imap_host, imap_port, smtp_user, smtp_pass_encrypted FROM public.sending_accounts WHERE account_type = 'outreach_satellite' AND status = 'active'"
    );

    for (const account of accounts) {
      if (outOfTime()) break;
      if (!account.imap_host || !account.smtp_pass_encrypted) continue;
      let client: ImapFlow | null = null;
      try {
        client = new ImapFlow({
          host: account.imap_host,
          port: account.imap_port || 993,
          secure: (account.imap_port || 993) === 993,
          auth: { user: account.smtp_user || account.email, pass: decryptSecret(account.smtp_pass_encrypted) },
          logger: false,
          socketTimeout: 30_000,
        });
        await client.connect();
        const lock = await client.getMailboxLock('INBOX');
        try {
          const since = new Date(Date.now() - LOOKBACK_DAYS * 86_400_000);
          const uids = ((await client.search({ seen: false, since }, { uid: true })) || [])
            .sort((a, b) => b - a)
            .slice(0, MAX_PER_ACCOUNT);

          for (const uid of uids) {
            if (outOfTime()) break;
            const msg = await client.fetchOne(String(uid), { source: true }, { uid: true });
            if (!msg || !msg.source) continue;
            const raw = msg.source.toString('utf8');
            const parsed = await simpleParser(msg.source);
            const fromAddress = parsed.from?.value?.[0]?.address?.toLowerCase() || '';
            const messageId = parsed.messageId ? normalizeMessageId(parsed.messageId) : null;

            // Đã lưu ở lượt trước (ví dụ đánh dấu đã đọc thất bại): chỉ cần đánh dấu lại
            if (messageId) {
              const dup = await query('SELECT 1 FROM public.email_messages WHERE message_id_header = $1 LIMIT 1', [
                messageId,
              ]);
              if (dup.length > 0) {
                await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
                continue;
              }
            }

            if (isBounce(parsed, raw)) {
              // Thư báo lỗi: tìm thư gốc qua Message-ID đính kèm, dự phòng bằng địa chỉ người nhận trong báo cáo
              let leadId: string | null =
                (await findThreadByMessageIds([...referencedIds(parsed), ...embeddedMessageIds(raw)], account.id))
                  ?.lead_id ?? null;
              if (!leadId) {
                const recipients = bouncedRecipients(raw);
                if (recipients.length > 0) {
                  const rows = await query<{ id: string }>(
                    'SELECT id FROM public.leads WHERE lower(email) = ANY($1::text[]) LIMIT 1',
                    [recipients]
                  );
                  leadId = rows[0]?.id ?? null;
                }
              }
              if (!leadId) {
                stats.ignored++;
                continue; // không phải thư báo lỗi của chiến dịch: để nguyên cho người dùng tự xem
              }
              if (isPermanentBounce(raw)) {
                await query(
                  "UPDATE public.leads SET status = 'bounced' WHERE id = $1 AND status NOT IN ('onboarded_b2b', 'unsubscribed')",
                  [leadId]
                );
                await query(
                  `UPDATE public.campaign_leads SET is_completed = true, stopped_reason = 'bounced'
                   WHERE lead_id = $1 AND is_completed = false`,
                  [leadId]
                );
                stats.bounces++;
              }
              await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
              continue;
            }

            const match =
              (await findThreadByMessageIds(referencedIds(parsed), account.id)) ??
              (await findThreadByAddress(fromAddress, account.id));
            if (!match) {
              stats.ignored++;
              continue; // thư không liên quan tới khách trong danh bạ: không đánh dấu đã đọc
            }

            const auto = isAutoReply(parsed);
            await query(
              `INSERT INTO public.email_messages (thread_id, message_id_header, direction, body_text, body_html, sent_at, status)
               VALUES ($1, $2, 'inbound', $3, $4, $5, 'sent')`,
              [
                match.thread_id,
                messageId,
                (parsed.text || '').slice(0, 100_000),
                typeof parsed.html === 'string' ? parsed.html.slice(0, 200_000) : '',
                (parsed.date && !isNaN(parsed.date.getTime()) ? parsed.date : new Date()).toISOString(),
              ]
            );

            if (auto) {
              // Thư vắng mặt: ghi lại để xem, không coi là khách đã trả lời
              await query('UPDATE public.email_threads SET last_message_at = now() WHERE id = $1', [match.thread_id]);
              stats.autoReplies++;
            } else {
              await query('UPDATE public.email_threads SET last_message_at = now(), is_read = false WHERE id = $1', [
                match.thread_id,
              ]);
              await query("UPDATE public.leads SET status = 'replied' WHERE id = $1 AND status IN ('new', 'contacted')", [
                match.lead_id,
              ]);
              await query(
                `UPDATE public.campaign_leads SET is_completed = true, stopped_reason = 'replied'
                 WHERE lead_id = $1 AND is_completed = false`,
                [match.lead_id]
              );
              stats.replies++;
            }
            await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
          }
        } finally {
          lock.release();
        }
        await client.logout();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`IMAP sync error for ${account.email}:`, message);
        accountErrors.push({ email: account.email, error: message });
        await query('UPDATE public.sending_accounts SET last_error = $2 WHERE id = $1', [
          account.id,
          `IMAP: ${message}`.slice(0, 500),
        ]).catch(() => {});
        client?.close();
      }
    }

    return NextResponse.json({
      success: true,
      syncedCount: stats.replies + stats.autoReplies,
      ...stats,
      errors: accountErrors,
    });
  } catch (err) {
    const details = err instanceof Error ? err.message : String(err);
    console.error('Cron imap-sync error:', details);
    return NextResponse.json({ error: 'Cron imap-sync failed', details }, { status: 500 });
  }
}

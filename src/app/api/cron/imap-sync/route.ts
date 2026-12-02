import { NextRequest, NextResponse } from 'next/server';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { isDatabaseConfigured, query } from '@/lib/db';
import { decryptSecret } from '@/lib/crypto';

function verifyCronSecret(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const querySecret = req.nextUrl.searchParams.get('secret');
  const authHeader = req.headers.get('authorization');
  return querySecret === secret || authHeader === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 });
  }

  let syncedCount = 0;
  const accountErrors: { email: string; error: string }[] = [];
  try {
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
      if (!account.imap_host || !account.smtp_user || !account.smtp_pass_encrypted) continue;
      let client: ImapFlow | null = null;
      try {
        const password = decryptSecret(account.smtp_pass_encrypted);
        client = new ImapFlow({
          host: account.imap_host,
          port: account.imap_port || 993,
          secure: true,
          auth: { user: account.smtp_user, pass: password },
          logger: false,
        });
        await client.connect();
        const lock = await client.getMailboxLock('INBOX');
        try {
          const unseenUids = await client.search({ seen: false });
          for (const uid of unseenUids || []) {
            const msg = await client.fetchOne(uid, { source: true });
            if (!msg || !msg.source) continue;
            const parsed = await simpleParser(msg.source);
            const fromAddress = parsed.from?.value?.[0]?.address?.toLowerCase() || '';
            const bodyText = parsed.text || '';
            const subject = parsed.subject || '(Không có tiêu đề)';
            const isBounce =
              fromAddress.includes('mailer-daemon') ||
              bodyText.includes('550 ') ||
              subject.toLowerCase().includes('undeliverable');

            const domain = fromAddress.split('@')[1] || '';
            const matchedLeads = await query<{ id: string }>(
              'SELECT id FROM public.leads WHERE lower(email) = $1 OR lower(email) LIKE $2 LIMIT 1',
              [fromAddress, `%@${domain}`]
            );
            const lead = matchedLeads[0];
            if (!lead) continue;

            if (isBounce) {
              await query("UPDATE public.leads SET status = 'bounced' WHERE id = $1", [lead.id]);
              await query(
                "UPDATE public.campaign_leads SET is_completed = true, stopped_reason = 'bounced_550' WHERE lead_id = $1",
                [lead.id]
              );
              continue;
            }

            const existingThreads = await query<{ id: string }>(
              'SELECT id FROM public.email_threads WHERE lead_id = $1 AND sending_account_id = $2 ORDER BY last_message_at DESC LIMIT 1',
              [lead.id, account.id]
            );

            let threadId = existingThreads[0]?.id;
            if (!threadId) {
              const newThread = await query<{ id: string }>(
                `INSERT INTO public.email_threads (lead_id, sending_account_id, subject, last_message_at, is_read, sentiment)
                 VALUES ($1, $2, $3, now(), false, 'none') RETURNING id`,
                [lead.id, account.id, subject]
              );
              threadId = newThread[0]?.id;
            } else {
              await query(
                'UPDATE public.email_threads SET last_message_at = now(), is_read = false WHERE id = $1',
                [threadId]
              );
            }

            if (threadId) {
              await query(
                `INSERT INTO public.email_messages (thread_id, message_id_header, direction, body_text, sent_at, status)
                 VALUES ($1, $2, 'inbound', $3, $4, 'sent')`,
                [
                  threadId,
                  parsed.messageId || null,
                  bodyText,
                  (parsed.date || new Date()).toISOString(),
                ]
              );
            }

            await query("UPDATE public.leads SET status = 'replied' WHERE id = $1", [lead.id]);
            await query(
              "UPDATE public.campaign_leads SET is_completed = true, stopped_reason = 'replied' WHERE lead_id = $1",
              [lead.id]
            );
            await client.messageFlagsAdd(uid, ['\\Seen']);
            syncedCount++;
          }
        } finally {
          lock.release();
        }
        await client.logout();
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`IMAP sync error for ${account.email}:`, message);
        accountErrors.push({ email: account.email, error: message });
      }
    }

    return NextResponse.json({
      success: true,
      syncedCount,
      errors: accountErrors,
    });
  } catch (err) {
    const details = err instanceof Error ? err.message : String(err);
    console.error('Cron imap-sync error:', details);
    return NextResponse.json(
      { error: 'Cron imap-sync failed', details },
      { status: 500 }
    );
  }
}

import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { createSupabaseAdminClient } from '../lib/supabase/server';
import { decryptSecret } from '../lib/crypto';
import { cancelPendingJobsForLead } from './queues';

/**
 * Polls unseen emails on all active outreach_satellite accounts,
 * matches sender against leads, logs inbound messages, marks thread unread,
 * sets lead status = 'replied' (or 'bounced' on 550), and cancels pending follow-ups.
 */
export async function syncImapAccounts(): Promise<void> {
  const supabase = createSupabaseAdminClient();
  if (!supabase) return;

  const { data: accounts } = await supabase
    .from('sending_accounts')
    .select('*')
    .eq('account_type', 'outreach_satellite')
    .eq('status', 'active');

  if (!accounts || accounts.length === 0) return;

  for (const account of accounts) {
    if (!account.imap_host || !account.smtp_user || !account.smtp_pass_encrypted) {
      continue;
    }

    let client: ImapFlow | null = null;
    try {
      const password = decryptSecret(account.smtp_pass_encrypted);
      client = new ImapFlow({
        host: account.imap_host,
        port: account.imap_port || 993,
        secure: true,
        auth: {
          user: account.smtp_user,
          pass: password,
        },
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

          // Match lead by exact email or company domain
          const domain = fromAddress.split('@')[1] || '';
          const { data: matchedLeads } = await supabase
            .from('leads')
            .select('*')
            .or(`email.ilike.${fromAddress},email.ilike.%@${domain}`)
            .limit(1);

          const lead = matchedLeads?.[0];
          if (!lead) continue;

          if (isBounce) {
            await supabase.from('leads').update({ status: 'bounced' }).eq('id', lead.id);
            await supabase
              .from('campaign_leads')
              .update({ is_completed: true, stopped_reason: 'bounced_550' })
              .eq('lead_id', lead.id);
            await cancelPendingJobsForLead(lead.id);
            continue;
          }

          // Upsert thread
          const { data: existingThread } = await supabase
            .from('email_threads')
            .select('*')
            .eq('lead_id', lead.id)
            .eq('sending_account_id', account.id)
            .order('last_message_at', { ascending: false })
            .limit(1)
            .single();

          let threadId = existingThread?.id;
          if (!threadId) {
            const { data: newThread } = await supabase
              .from('email_threads')
              .insert({
                lead_id: lead.id,
                sending_account_id: account.id,
                subject,
                last_message_at: new Date().toISOString(),
                is_read: false,
                sentiment: 'none',
              })
              .select()
              .single();
            threadId = newThread?.id;
          } else {
            await supabase
              .from('email_threads')
              .update({
                last_message_at: new Date().toISOString(),
                is_read: false,
              })
              .eq('id', threadId);
          }

          if (threadId) {
            await supabase.from('email_messages').insert({
              thread_id: threadId,
              message_id_header: parsed.messageId || null,
              direction: 'inbound',
              body_text: bodyText,
              body_html: typeof parsed.html === 'string' ? parsed.html : '',
              sent_at: (parsed.date || new Date()).toISOString(),
              status: 'sent',
            });
          }

          // Auto-Stop sequence for this lead
          await supabase.from('leads').update({ status: 'replied' }).eq('id', lead.id);
          await supabase
            .from('campaign_leads')
            .update({ is_completed: true, stopped_reason: 'replied' })
            .eq('lead_id', lead.id);
          await cancelPendingJobsForLead(lead.id);

          await client.messageFlagsAdd(uid, ['\\Seen']);
        }
      } finally {
        lock.release();
      }

      await client.logout();
    } catch (err) {
      console.error(`IMAP sync error for ${account.email}:`, err);
      await supabase
        .from('sending_accounts')
        .update({
          status: 'error',
          last_error: err instanceof Error ? err.message : 'Lỗi kết nối IMAP',
        })
        .eq('id', account.id);
    }
  }
}

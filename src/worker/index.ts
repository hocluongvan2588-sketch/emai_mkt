import 'dotenv/config';
import { Worker } from 'bullmq';
import nodemailer, { type SentMessageInfo } from 'nodemailer';
import { query } from '../lib/db';
import { decryptSecret } from '../lib/crypto';
import { parseTemplate } from '../lib/spintax';
import { OUTREACH_QUEUE_NAME, OutreachJobPayload, redisConnection } from './queues';
import { resetDailyLimits, runInboxRotationTick } from './inbox-rotation';
import { syncImapAccounts } from './imap-sync';

interface AccountRow {
  id: string; email: string; sender_name: string; smtp_host: string | null;
  smtp_port: number | null; smtp_user: string | null; smtp_pass_encrypted: string | null;
  sent_today: number; status: string;
}
interface LeadRow { id: string; email: string; first_name: string; last_name: string; company_name: string; status: string; }
interface StepRow { step_order: number; delay_days: number; }

const worker = new Worker<OutreachJobPayload>(
  OUTREACH_QUEUE_NAME,
  async (job) => {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL chưa được cấu hình cho Worker');
    const { campaignId, campaignLeadId, leadId, sendingAccountId, stepOrder, subjectTemplate, bodyTemplate } = job.data;
    const [accounts, leads, campaigns] = await Promise.all([
      query<AccountRow>(`SELECT * FROM public.sending_accounts WHERE id = $1 LIMIT 1`, [sendingAccountId]),
      query<LeadRow>(`SELECT * FROM public.leads WHERE id = $1 LIMIT 1`, [leadId]),
      query<{ status: string }>(`SELECT status FROM public.campaigns WHERE id = $1 LIMIT 1`, [campaignId]),
    ]);
    const account = accounts[0];
    const lead = leads[0];
    if (!account || !lead || account.status !== 'active' || campaigns[0]?.status !== 'active') return;
    if (['replied', 'bounced', 'unsubscribed'].includes(lead.status)) return;
    if (!account.smtp_host || !account.smtp_user || !account.smtp_pass_encrypted) {
      throw new Error(`Tài khoản ${account.email} chưa cấu hình SMTP đầy đủ`);
    }

    const subject = parseTemplate(subjectTemplate, lead);
    const bodyText = parseTemplate(bodyTemplate, lead);
    const transporter = nodemailer.createTransport({
      host: account.smtp_host,
      port: account.smtp_port || 587,
      secure: account.smtp_port === 465,
      auth: { user: account.smtp_user, pass: decryptSecret(account.smtp_pass_encrypted) },
    });

    let info: SentMessageInfo;
    try {
      info = await transporter.sendMail({
        from: `"${(account.sender_name || '').replace(/["\\\r\n]/g, '')}" <${account.email}>`,
        to: lead.email,
        subject,
        text: bodyText,
        html: job.data.plainTextOnly ? undefined : bodyText.replace(/\n/g, '<br/>'),
      });
    } finally {
      transporter.close();
    }

    await query(`UPDATE public.sending_accounts SET sent_today = sent_today + 1 WHERE id = $1`, [account.id]);
    if (lead.status === 'new') await query(`UPDATE public.leads SET status = 'contacted' WHERE id = $1 AND status = 'new'`, [lead.id]);

    const threads = await query<{ id: string }>(
      `INSERT INTO public.email_threads (lead_id, campaign_id, sending_account_id, subject, last_message_at, is_read, sentiment)
       VALUES ($1, $2, $3, $4, now(), true, 'none') RETURNING id`,
      [lead.id, campaignId, account.id, subject]
    );
    if (threads[0]) {
      await query(
        `INSERT INTO public.email_messages (thread_id, message_id_header, direction, body_text, sent_at, status)
         VALUES ($1, $2, 'outbound', $3, now(), 'sent')`,
        [threads[0].id, info.messageId || null, bodyText]
      );
    }

    const nextSteps = await query<StepRow>(
      `SELECT step_order, delay_days FROM public.campaign_steps WHERE campaign_id = $1 AND step_order = $2 LIMIT 1`,
      [campaignId, stepOrder + 1]
    );
    if (nextSteps[0]) {
      await query(
        `UPDATE public.campaign_leads SET current_step = $2, next_send_at = now() + ($3 * interval '1 day') WHERE id = $1`,
        [campaignLeadId, stepOrder, nextSteps[0].delay_days || 1]
      );
    } else {
      await query(
        `UPDATE public.campaign_leads SET current_step = $2, is_completed = true WHERE id = $1`,
        [campaignLeadId, stepOrder]
      );
    }
  },
  { connection: redisConnection as unknown as import('bullmq').ConnectionOptions, concurrency: 5 }
);

worker.on('failed', (job, err) => {
  console.error(`[Vexim Worker] Job ${job?.id} failed:`, err.message);
});
worker.on('error', (err) => console.error('[Vexim Worker] Worker error:', err));

// Run once at startup, then poll each minute, so campaigns do not wait for the first interval.
runInboxRotationTick().catch((err) => console.error('[Vexim Worker] Initial campaign scan failed:', err));
setInterval(() => runInboxRotationTick().catch((err) => console.error('[Vexim Worker] Campaign scan failed:', err)), 60_000);
setInterval(() => syncImapAccounts().catch((err) => console.error('[Vexim Worker] IMAP sync failed:', err)), 90_000);

let lastResetDay = new Date().getUTCDate();
setInterval(() => {
  const currentDay = new Date().getUTCDate();
  if (currentDay !== lastResetDay) {
    lastResetDay = currentDay;
    resetDailyLimits().catch((err) => console.error('[Vexim Worker] Daily counter reset failed:', err));
  }
}, 60_000);

console.log('🚀 Vexim Mail Engine Worker đã khởi động (Neon Campaign Queue + Inbox Rotation)');

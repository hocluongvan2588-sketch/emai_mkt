import 'dotenv/config';
import { Worker } from 'bullmq';
import nodemailer from 'nodemailer';
import { createSupabaseAdminClient } from '../lib/supabase/server';
import { decryptSecret } from '../lib/crypto';
import { parseTemplate } from '../lib/spintax';
import { OUTREACH_QUEUE_NAME, OutreachJobPayload, redisConnection } from './queues';
import { resetDailyLimits, runInboxRotationTick } from './inbox-rotation';
import { syncImapAccounts } from './imap-sync';

const worker = new Worker<OutreachJobPayload>(
  OUTREACH_QUEUE_NAME,
  async (job) => {
    const supabase = createSupabaseAdminClient();
    if (!supabase) return;

    const {
      campaignId,
      campaignLeadId,
      leadId,
      sendingAccountId,
      stepOrder,
      subjectTemplate,
      bodyTemplate,
      plainTextOnly,
    } = job.data;

    const [{ data: account }, { data: lead }] = await Promise.all([
      supabase.from('sending_accounts').select('*').eq('id', sendingAccountId).single(),
      supabase.from('leads').select('*').eq('id', leadId).single(),
    ]);

    if (!account || !lead || account.status !== 'active') return;
    if (lead.status === 'replied' || lead.status === 'bounced' || lead.status === 'unsubscribed') {
      return;
    }

    const subject = parseTemplate(subjectTemplate, lead);
    const bodyText = parseTemplate(bodyTemplate, lead);

    if (!account.smtp_host || !account.smtp_user || !account.smtp_pass_encrypted) {
      throw new Error(`Tài khoản ${account.email} chưa cấu hình SMTP đầy đủ`);
    }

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
      to: lead.email,
      subject,
      text: bodyText,
      html: plainTextOnly ? undefined : bodyText.replace(/\n/g, '<br/>'),
    });

    // Update account sent_today
    await supabase
      .from('sending_accounts')
      .update({ sent_today: (account.sent_today || 0) + 1 })
      .eq('id', account.id);

    // Update lead status if still new
    if (lead.status === 'new') {
      await supabase.from('leads').update({ status: 'contacted' }).eq('id', lead.id);
    }

    // Log thread & message
    const { data: thread } = await supabase
      .from('email_threads')
      .insert({
        lead_id: lead.id,
        campaign_id: campaignId,
        sending_account_id: account.id,
        subject,
        last_message_at: new Date().toISOString(),
        is_read: true,
        sentiment: 'none',
      })
      .select()
      .single();

    if (thread) {
      await supabase.from('email_messages').insert({
        thread_id: thread.id,
        message_id_header: info.messageId || null,
        direction: 'outbound',
        body_text: bodyText,
        sent_at: new Date().toISOString(),
        status: 'sent',
      });
    }

    // Advance campaign_leads to next step
    const { data: nextStep } = await supabase
      .from('campaign_steps')
      .select('*')
      .eq('campaign_id', campaignId)
      .eq('step_order', stepOrder + 1)
      .single();

    if (nextStep) {
      const nextSendAt = new Date(
        Date.now() + (nextStep.delay_days || 1) * 24 * 60 * 60 * 1000
      ).toISOString();
      await supabase
        .from('campaign_leads')
        .update({ current_step: stepOrder, next_send_at: nextSendAt })
        .eq('id', campaignLeadId);
    } else {
      await supabase
        .from('campaign_leads')
        .update({ current_step: stepOrder, is_completed: true })
        .eq('id', campaignLeadId);
    }
  },
  {
    connection: redisConnection as unknown as import('bullmq').ConnectionOptions,
    concurrency: 5,
  }
);

worker.on('failed', (job, err) => {
  console.error(`[Vexim Worker] Job ${job?.id} failed:`, err.message);
});

// Cron-like intervals (60s rotation, 90s IMAP sync, midnight reset check)
setInterval(() => {
  runInboxRotationTick().catch(console.error);
}, 60 * 1000);

setInterval(() => {
  syncImapAccounts().catch(console.error);
}, 90 * 1000);

let lastResetDay = new Date().getUTCDate();
setInterval(() => {
  const currentDay = new Date().getUTCDate();
  if (currentDay !== lastResetDay) {
    lastResetDay = currentDay;
    resetDailyLimits().catch(console.error);
  }
}, 60 * 1000);

console.log('🚀 Vexim Mail Engine Worker đã khởi động (Inbox Rotation + IMAP Sync 24/7)');

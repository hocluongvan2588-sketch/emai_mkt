import { NextRequest, NextResponse } from 'next/server';
import nodemailer from 'nodemailer';
import { isDatabaseConfigured, query } from '@/lib/db';
import { decryptSecret } from '@/lib/crypto';
import { parseTemplate } from '@/lib/spintax';

function verifyCronSecret(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true;
  const querySecret = req.nextUrl.searchParams.get('secret');
  const authHeader = req.headers.get('authorization');
  return querySecret === secret || authHeader === `Bearer ${secret}`;
}

function isWithinSchedule(
  timezone: string,
  scheduleDays: number[],
  startHour: number,
  endHour: number
): boolean {
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'America/New_York',
      hour12: false,
      weekday: 'short',
      hour: 'numeric',
    });
    const parts = formatter.formatToParts(now);
    const weekdayStr = parts.find((p) => p.type === 'weekday')?.value || 'Mon';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value || '12');
    const dayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const dayNum = dayMap[weekdayStr] ?? 1;
    return scheduleDays.includes(dayNum) && hour >= startHour && hour < endHour;
  } catch {
    return true;
  }
}

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 });
  }

  let sentCount = 0;
  try {
    const campaigns = await query<{
      id: string;
      sending_account_ids: string[];
      schedule_days: number[];
      start_hour: number;
      end_hour: number;
      target_timezone: string;
      plain_text_only: boolean;
    }>("SELECT * FROM public.campaigns WHERE status = 'active'");

    for (const campaign of campaigns) {
      const inWindow = isWithinSchedule(
        campaign.target_timezone,
        campaign.schedule_days || [1, 2, 3, 4, 5],
        campaign.start_hour ?? 8,
        campaign.end_hour ?? 17
      );
      if (!inWindow) continue;

      const accounts = await query<{
        id: string;
        email: string;
        sender_name: string;
        smtp_host: string;
        smtp_port: number;
        smtp_user: string;
        smtp_pass_encrypted: string;
        daily_limit: number;
        sent_today: number;
      }>(
        `SELECT * FROM public.sending_accounts
         WHERE id = ANY($1::uuid[]) AND status = 'active' AND sent_today < daily_limit
         ORDER BY sent_today ASC`,
        [campaign.sending_account_ids || []]
      );
      if (accounts.length === 0) continue;

      const dueLeads = await query<{
        id: string;
        lead_id: string;
        current_step: number;
      }>(
        `SELECT id, lead_id, current_step FROM public.campaign_leads
         WHERE campaign_id = $1 AND is_completed = false AND next_send_at <= now()
         ORDER BY next_send_at ASC LIMIT 3`,
        [campaign.id]
      );
      if (dueLeads.length === 0) continue;

      const steps = await query<{
        step_order: number;
        delay_days: number;
        subject_template: string;
        body_template: string;
      }>(
        'SELECT step_order, delay_days, subject_template, body_template FROM public.campaign_steps WHERE campaign_id = $1 ORDER BY step_order ASC',
        [campaign.id]
      );

      let accIdx = 0;
      for (const cl of dueLeads) {
        const nextStepOrder = (cl.current_step || 0) + 1;
        const step = steps.find((s) => s.step_order === nextStepOrder);
        if (!step) {
          await query('UPDATE public.campaign_leads SET is_completed = true WHERE id = $1', [cl.id]);
          continue;
        }

        const leadRows = await query<{
          id: string;
          email: string;
          first_name: string;
          last_name: string;
          company_name: string;
          hs_code: string;
          product_category: string;
          status: string;
        }>('SELECT * FROM public.leads WHERE id = $1 LIMIT 1', [cl.lead_id]);
        const lead = leadRows[0];
        if (!lead || ['replied', 'bounced', 'unsubscribed'].includes(lead.status)) {
          await query('UPDATE public.campaign_leads SET is_completed = true WHERE id = $1', [cl.id]);
          continue;
        }

        const account = accounts[accIdx % accounts.length];
        accIdx++;
        if (!account.smtp_host || !account.smtp_user || !account.smtp_pass_encrypted) continue;

        const password = decryptSecret(account.smtp_pass_encrypted);
        const transporter = nodemailer.createTransport({
          host: account.smtp_host,
          port: account.smtp_port || 587,
          secure: account.smtp_port === 465,
          auth: { user: account.smtp_user, pass: password },
        });

        const subject = parseTemplate(step.subject_template, lead);
        const bodyText = parseTemplate(step.body_template, lead);

        const info = await transporter.sendMail({
          from: `"${account.sender_name}" <${account.email}>`,
          to: lead.email,
          subject,
          text: bodyText,
          html: campaign.plain_text_only ? undefined : bodyText.replace(/\n/g, '<br/>'),
        });

        await query('UPDATE public.sending_accounts SET sent_today = sent_today + 1 WHERE id = $1', [
          account.id,
        ]);
        if (lead.status === 'new') {
          await query("UPDATE public.leads SET status = 'contacted' WHERE id = $1", [lead.id]);
        }

        const threadRows = await query<{ id: string }>(
          `INSERT INTO public.email_threads (lead_id, campaign_id, sending_account_id, subject, last_message_at, is_read, sentiment)
           VALUES ($1, $2, $3, $4, now(), true, 'none') RETURNING id`,
          [lead.id, campaign.id, account.id, subject]
        );
        if (threadRows[0]) {
          await query(
            `INSERT INTO public.email_messages (thread_id, message_id_header, direction, body_text, sent_at, status)
             VALUES ($1, $2, 'outbound', $3, now(), 'sent')`,
            [threadRows[0].id, info.messageId || null, bodyText]
          );
        }

        const nextStep = steps.find((s) => s.step_order === nextStepOrder + 1);
        if (nextStep) {
          await query(
            `UPDATE public.campaign_leads
             SET current_step = $1, next_send_at = now() + ($2 || ' days')::interval
             WHERE id = $3`,
            [nextStepOrder, String(nextStep.delay_days || 1), cl.id]
          );
        } else {
          await query(
            'UPDATE public.campaign_leads SET current_step = $1, is_completed = true WHERE id = $2',
            [nextStepOrder, cl.id]
          );
        }
        sentCount++;
      }
    }

    return NextResponse.json({ success: true, sentCount });
  } catch (err) {
    console.error('Cron send-batch error:', err);
    return NextResponse.json({ error: 'Cron send-batch failed' }, { status: 500 });
  }
}

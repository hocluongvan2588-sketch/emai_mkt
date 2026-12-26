import { query } from '../lib/db';
import { outreachQueue } from './queues';

function isWithinSchedule(
  timezone: string,
  scheduleDays: number[],
  startHour: number,
  endHour: number
): boolean {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'America/New_York',
      hour12: false,
      weekday: 'short',
      hour: 'numeric',
    }).formatToParts(new Date());
    const dayMap: Record<string, number> = {
      Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
    };
    const day = dayMap[parts.find((p) => p.type === 'weekday')?.value || 'Mon'] ?? 1;
    const hour = Number(parts.find((p) => p.type === 'hour')?.value || '12');
    return scheduleDays.includes(day) && hour >= startHour && hour < endHour;
  } catch {
    console.error(`[Vexim Worker] Invalid campaign timezone: ${timezone}`);
    return false;
  }
}

function randomDelayMs(minSeconds: number, maxSeconds: number): number {
  const min = Math.max(10, minSeconds);
  const max = Math.max(min, maxSeconds);
  return (Math.floor(Math.random() * (max - min + 1)) + min) * 1000;
}

interface CampaignRow {
  id: string;
  target_timezone: string;
  schedule_days: number[];
  start_hour: number;
  end_hour: number;
  sending_account_ids: string[];
  min_delay_seconds: number;
  max_delay_seconds: number;
  plain_text_only: boolean;
}
interface AccountRow { id: string; sent_today: number; daily_limit: number; }
interface DueLeadRow { id: string; lead_id: string; current_step: number; }
interface StepRow { step_order: number; subject_template: string; body_template: string; }

/** Checks active campaigns in Neon and enqueues due first/follow-up emails. */
export async function runInboxRotationTick(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error('[Vexim Worker] DATABASE_URL is missing; campaign scheduler skipped');
    return;
  }
  const campaigns = await query<CampaignRow>(
    `SELECT id, target_timezone, schedule_days, start_hour, end_hour,
            sending_account_ids, min_delay_seconds, max_delay_seconds, plain_text_only
     FROM public.campaigns WHERE status = 'active'`
  );

  for (const campaign of campaigns) {
    if (!isWithinSchedule(campaign.target_timezone, campaign.schedule_days || [1, 2, 3, 4, 5], campaign.start_hour ?? 8, campaign.end_hour ?? 17)) continue;
    const accounts = await query<AccountRow>(
      `SELECT id, sent_today, daily_limit FROM public.sending_accounts
       WHERE id = ANY($1::uuid[]) AND status = 'active' AND sent_today < daily_limit
       ORDER BY sent_today ASC`,
      [campaign.sending_account_ids || []]
    );
    if (accounts.length === 0) continue;

    const dueLeads = await query<DueLeadRow>(
      `SELECT cl.id, cl.lead_id, cl.current_step
       FROM public.campaign_leads cl
       JOIN public.leads l ON l.id = cl.lead_id
       WHERE cl.campaign_id = $1 AND cl.is_completed = false
         AND cl.next_send_at <= now()
         AND l.status NOT IN ('replied', 'bounced', 'unsubscribed')
       ORDER BY cl.next_send_at ASC
       LIMIT $2`,
      [campaign.id, accounts.length * 2]
    );
    if (dueLeads.length === 0) continue;

    const steps = await query<StepRow>(
      `SELECT step_order, subject_template, body_template
       FROM public.campaign_steps WHERE campaign_id = $1 ORDER BY step_order ASC`,
      [campaign.id]
    );
    if (steps.length === 0) continue;

    for (let i = 0; i < dueLeads.length; i++) {
      const cl = dueLeads[i];
      const nextStepOrder = (cl.current_step || 0) + 1;
      const step = steps.find((s) => s.step_order === nextStepOrder);
      if (!step) {
        await query(`UPDATE public.campaign_leads SET is_completed = true WHERE id = $1`, [cl.id]);
        continue;
      }

      const account = accounts[i % accounts.length];
      const delayMs = randomDelayMs(campaign.min_delay_seconds ?? 240, campaign.max_delay_seconds ?? 600);
      await outreachQueue.add(
        `send-${campaign.id}-${cl.lead_id}-step-${nextStepOrder}`,
        {
          campaignId: campaign.id,
          campaignLeadId: cl.id,
          leadId: cl.lead_id,
          sendingAccountId: account.id,
          stepOrder: nextStepOrder,
          subjectTemplate: step.subject_template,
          bodyTemplate: step.body_template,
          plainTextOnly: Boolean(campaign.plain_text_only),
        },
        { delay: delayMs, jobId: `${campaign.id}-${cl.id}-step-${nextStepOrder}` }
      );
      // Reserve the lead until the queued job executes, avoiding duplicate enqueue on each tick.
      await query(
        `UPDATE public.campaign_leads SET next_send_at = now() + interval '1 day' WHERE id = $1`,
        [cl.id]
      );
    }
  }
}

/** Resets daily send counters in Neon at UTC midnight. */
export async function resetDailyLimits(): Promise<void> {
  if (!process.env.DATABASE_URL) return;
  await query(`UPDATE public.sending_accounts SET sent_today = 0 WHERE sent_today <> 0`);
}

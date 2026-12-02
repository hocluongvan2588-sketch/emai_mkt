import { createSupabaseAdminClient } from '../lib/supabase/server';
import { outreachQueue } from './queues';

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

function randomDelayMs(minSeconds: number, maxSeconds: number): number {
  const min = Math.max(10, minSeconds);
  const max = Math.max(min, maxSeconds);
  return (Math.floor(Math.random() * (max - min + 1)) + min) * 1000;
}

/**
 * Runs every minute: checks active campaigns within their target timezone window,
 * rotates active sending accounts (sent_today < daily_limit), and enqueues BullMQ jobs.
 */
export async function runInboxRotationTick(): Promise<void> {
  const supabase = createSupabaseAdminClient();
  if (!supabase) return;

  const { data: campaigns } = await supabase
    .from('campaigns')
    .select('*')
    .eq('status', 'active');

  if (!campaigns || campaigns.length === 0) return;

  for (const campaign of campaigns) {
    const inWindow = isWithinSchedule(
      campaign.target_timezone,
      campaign.schedule_days || [1, 2, 3, 4, 5],
      campaign.start_hour ?? 8,
      campaign.end_hour ?? 17
    );

    if (!inWindow) continue;

    const { data: accounts } = await supabase
      .from('sending_accounts')
      .select('*')
      .in('id', campaign.sending_account_ids || [])
      .eq('status', 'active');

    const availableAccounts = (accounts || []).filter(
      (acc) => acc.sent_today < acc.daily_limit
    );
    if (availableAccounts.length === 0) continue;

    const { data: dueLeads } = await supabase
      .from('campaign_leads')
      .select('*')
      .eq('campaign_id', campaign.id)
      .eq('is_completed', false)
      .lte('next_send_at', new Date().toISOString())
      .limit(availableAccounts.length * 2);

    if (!dueLeads || dueLeads.length === 0) continue;

    const { data: steps } = await supabase
      .from('campaign_steps')
      .select('*')
      .eq('campaign_id', campaign.id)
      .order('step_order', { ascending: true });

    if (!steps || steps.length === 0) continue;

    let accountIdx = 0;
    for (const cl of dueLeads) {
      const nextStepOrder = (cl.current_step || 0) + 1;
      const step = steps.find((s) => s.step_order === nextStepOrder);

      if (!step) {
        await supabase
          .from('campaign_leads')
          .update({ is_completed: true })
          .eq('id', cl.id);
        continue;
      }

      const account = availableAccounts[accountIdx % availableAccounts.length];
      accountIdx++;

      const delayMs = randomDelayMs(
        campaign.min_delay_seconds ?? 240,
        campaign.max_delay_seconds ?? 600
      );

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
        { delay: delayMs }
      );

      // Push next_send_at forward to avoid duplicate enqueuing before job runs
      await supabase
        .from('campaign_leads')
        .update({
          next_send_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
        })
        .eq('id', cl.id);
    }
  }
}

/**
 * Resets sent_today = 0 for all sending accounts at 00:00 daily.
 */
export async function resetDailyLimits(): Promise<void> {
  const supabase = createSupabaseAdminClient();
  if (!supabase) return;
  await supabase.from('sending_accounts').update({ sent_today: 0 }).neq('sent_today', 0);
}

import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';
import { ensureRuntimeSchema } from '@/lib/schema';
import { todayLimitSql } from '@/lib/warmup';
import { parseTemplate } from '@/lib/spintax';
import {
  createSmtpTransport,
  formatFrom,
  isAuthError,
  stripReplyPrefix,
  verifyCronSecret,
} from '@/lib/mailer';
import { buildFooter, getAppBaseUrl, oneClickUnsubscribeUrl, unsubscribeUrl } from '@/lib/unsubscribe';
import { buildEmailHtml, buildEmailText } from '@/lib/email-html';
import { DEFAULT_CTA_TEXT, trackedLinkUrl } from '@/lib/click-tracking';

/** Tên công ty in ở đầu email kiểu "chữ + nút bấm". */
const BRAND_NAME = process.env.COMPANY_BRAND_NAME || 'Vexim Global';

// Một lượt gửi có thể mất vài chục giây khi nhiều hộp thư cùng gửi
export const maxDuration = 60;

/** Dừng nhận việc mới khi lượt chạy đã dùng gần hết thời gian cho phép. */
const RUN_BUDGET_MS = 45_000;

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
    const hour = Number(parts.find((p) => p.type === 'hour')?.value || '12') % 24;
    const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dayNum = dayMap[weekdayStr] ?? 1;
    return scheduleDays.includes(dayNum) && hour >= startHour && hour < endHour;
  } catch {
    return true;
  }
}

/**
 * Hộp thư được gửi tiếp khi đã nghỉ đủ một khoảng ngẫu nhiên trong [min, max] giây
 * kể từ email gần nhất. Mỗi lượt cron gieo lại số ngẫu nhiên, nên khoảng cách thực tế
 * giữa hai email rải đều trong khoảng đã cấu hình.
 */
function hasRested(lastSentAt: Date | null, minSec: number, maxSec: number): boolean {
  if (!lastSentAt) return true;
  const lo = Math.max(0, minSec);
  const hi = Math.max(lo, maxSec);
  const wait = lo + Math.random() * (hi - lo);
  return (Date.now() - new Date(lastSentAt).getTime()) / 1000 >= wait;
}

interface Account {
  id: string;
  email: string;
  sender_name: string;
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_user: string | null;
  smtp_pass_encrypted: string | null;
  sent_today: number;
  daily_limit: number;
  last_sent_at: Date | null;
  signature: string | null;
}

interface DueLead {
  id: string;
  lead_id: string;
  current_step: number;
  thread_id: string | null;
  thread_account_id: string | null;
  thread_subject: string | null;
}

export async function GET(req: NextRequest) {
  if (!verifyCronSecret(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'DATABASE_URL not configured' }, { status: 500 });
  }

  const baseUrl = getAppBaseUrl(req.nextUrl.origin);
  const startedAt = Date.now();
  const outOfTime = () => Date.now() - startedAt > RUN_BUDGET_MS;
  let sentCount = 0;
  const errors: { account: string; lead: string; error: string }[] = [];

  try {
    await ensureRuntimeSchema();
    const campaigns = await query<{
      id: string;
      sending_account_ids: string[];
      schedule_days: number[];
      start_hour: number;
      end_hour: number;
      target_timezone: string;
      plain_text_only: boolean;
      cta_text: string | null;
      cta_url: string | null;
      min_delay_seconds: number;
      max_delay_seconds: number;
    }>("SELECT * FROM public.campaigns WHERE status = 'active' ORDER BY created_at ASC");

    // Mỗi hộp thư gửi tối đa 1 email trong một lượt, kể cả khi dùng chung cho nhiều chiến dịch
    const usedAccounts = new Set<string>();

    for (const campaign of campaigns) {
      if (outOfTime()) break;
      const inWindow = isWithinSchedule(
        campaign.target_timezone,
        campaign.schedule_days || [1, 2, 3, 4, 5],
        campaign.start_hour ?? 8,
        campaign.end_hour ?? 17
      );
      if (!inWindow) continue;

      const accounts = await query<Account>(
        `SELECT sa.id, sa.email, sa.sender_name, sa.smtp_host, sa.smtp_port, sa.smtp_user,
                sa.smtp_pass_encrypted, sa.sent_today, sa.daily_limit, sa.signature,
                (SELECT max(m.sent_at)
                   FROM public.email_messages m
                   JOIN public.email_threads t ON t.id = m.thread_id
                  WHERE t.sending_account_id = sa.id AND m.direction = 'outbound') AS last_sent_at
         FROM public.sending_accounts sa
         -- Hộp thư đang làm nóng chỉ được gửi tới hạn mức của ngày hôm nay
         WHERE sa.id = ANY($1::uuid[]) AND sa.status = 'active' AND sa.sent_today < ${todayLimitSql('sa')}
           AND sa.smtp_host IS NOT NULL AND sa.smtp_pass_encrypted IS NOT NULL
         ORDER BY sa.sent_today ASC`,
        [campaign.sending_account_ids || []]
      );
      const ready = accounts.filter(
        (a) =>
          !usedAccounts.has(a.id) &&
          hasRested(a.last_sent_at, campaign.min_delay_seconds ?? 240, campaign.max_delay_seconds ?? 600)
      );
      if (ready.length === 0) continue;

      const steps = await query<{
        step_order: number;
        delay_days: number;
        subject_template: string;
        body_template: string;
      }>(
        'SELECT step_order, delay_days, subject_template, body_template FROM public.campaign_steps WHERE campaign_id = $1 ORDER BY step_order ASC',
        [campaign.id]
      );

      // Lấy dư một chút vì có khách phải chờ đúng hộp thư đã gửi email đầu
      const dueLeads = await query<DueLead>(
        `SELECT cl.id, cl.lead_id, cl.current_step,
                t.id AS thread_id, t.sending_account_id AS thread_account_id, t.subject AS thread_subject
         FROM public.campaign_leads cl
         LEFT JOIN LATERAL (
           SELECT id, sending_account_id, subject FROM public.email_threads
           WHERE lead_id = cl.lead_id AND campaign_id = cl.campaign_id
           ORDER BY created_at ASC LIMIT 1
         ) t ON true
         WHERE cl.campaign_id = $1 AND cl.is_completed = false AND cl.next_send_at <= now()
           AND cl.clicked_at IS NULL
         ORDER BY cl.next_send_at ASC
         LIMIT $2`,
        [campaign.id, ready.length * 5]
      );

      for (const cl of dueLeads) {
        if (ready.length === 0 || outOfTime()) break;

        const stepOrder = (cl.current_step || 0) + 1;
        const step = steps.find((s) => s.step_order === stepOrder);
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
          country: string;
          role_type: string;
          status: string;
        }>('SELECT * FROM public.leads WHERE id = $1 LIMIT 1', [cl.lead_id]);
        const lead = leadRows[0];
        if (!lead || ['replied', 'bounced', 'unsubscribed'].includes(lead.status)) {
          await query(
            "UPDATE public.campaign_leads SET is_completed = true, stopped_reason = COALESCE(stopped_reason, 'lead_status') WHERE id = $1",
            [cl.id]
          );
          continue;
        }

        // Email nhắc phải đi từ đúng hộp thư đã gửi email đầu để khách thấy cùng một người gửi
        const isFollowUp = Boolean(cl.thread_id);
        const accIdx = isFollowUp ? ready.findIndex((a) => a.id === cl.thread_account_id) : 0;
        if (accIdx < 0) continue; // hộp thư đó chưa sẵn sàng, đợi lượt sau
        const account = ready.splice(accIdx, 1)[0];
        usedAccounts.add(account.id);

        // Link riêng của khách này: bấm vào thì hệ thống ghi nhận rồi chuyển sang trang sàn
        const link = trackedLinkUrl(baseUrl, cl.id);
        const vars = { link_san: link, Link_San: link };

        const customSubject = (step.subject_template || '').trim();
        const isThreadReply = isFollowUp && !customSubject;

        let subject: string;
        let inReplyTo: string | undefined;
        let references: string[] | undefined;
        if (isThreadReply) {
          const original = stripReplyPrefix(cl.thread_subject || '');
          subject = `Re: ${original}`;
          const prev = await query<{ message_id_header: string }>(
            `SELECT message_id_header FROM public.email_messages
             WHERE thread_id = $1 AND message_id_header IS NOT NULL
             ORDER BY sent_at ASC`,
            [cl.thread_id]
          );
          references = prev.map((p) => p.message_id_header);
          inReplyTo = references[references.length - 1];
        } else {
          subject = parseTemplate(customSubject, lead, vars);
        }
        const bodyText = parseTemplate(step.body_template, lead, vars);

        // Chân email: địa chỉ công ty + link hủy nhận (bắt buộc theo CAN-SPAM)
        const footer = buildFooter(lead.role_type, unsubscribeUrl(baseUrl, lead.id));
        const oneClick = oneClickUnsubscribeUrl(baseUrl, lead.id);

        // Nếu chiến dịch chọn "Chữ + nút bấm", áp dụng HTML gọn (không ảnh) cho toàn bộ chuỗi email
        const withButton = !campaign.plain_text_only;
        const cta = withButton ? { text: campaign.cta_text || DEFAULT_CTA_TEXT, url: link } : null;
        const signature = account.signature || '';
        const mailText = buildEmailText({ body: bodyText, cta, signature, footer });
        const mailHtml = withButton
          ? buildEmailHtml({ subject, body: bodyText, cta, signature, brand: BRAND_NAME, footer })
          : undefined;

        let messageId: string | null = null;
        try {
          const info = await createSmtpTransport(account).sendMail({
            from: formatFrom(account),
            to: lead.email,
            subject,
            text: mailText,
            html: mailHtml,
            inReplyTo,
            references,
            list: { unsubscribe: oneClick },
            headers: { 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
          });
          messageId = info.messageId || null;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          errors.push({ account: account.email, lead: lead.email, error: message });
          // Sai mật khẩu: tắt hộp thư để hiện cảnh báo, các lỗi khác chỉ ghi lại và thử lại lượt sau
          await query(
            `UPDATE public.sending_accounts
             SET last_error = $2, status = CASE WHEN $3 THEN 'error'::account_status ELSE status END
             WHERE id = $1`,
            [account.id, message.slice(0, 500), isAuthError(err)]
          );
          continue;
        }

        await query(
          'UPDATE public.sending_accounts SET sent_today = sent_today + 1, last_error = NULL WHERE id = $1',
          [account.id]
        );
        if (lead.status === 'new') {
          await query("UPDATE public.leads SET status = 'contacted' WHERE id = $1", [lead.id]);
        }

        let threadId = isThreadReply ? cl.thread_id : null;
        if (threadId) {
          await query('UPDATE public.email_threads SET last_message_at = now() WHERE id = $1', [threadId]);
        } else {
          const threadRows = await query<{ id: string }>(
            `INSERT INTO public.email_threads (lead_id, campaign_id, sending_account_id, subject, last_message_at, is_read, sentiment)
             VALUES ($1, $2, $3, $4, now(), true, 'none') RETURNING id`,
            [lead.id, campaign.id, account.id, subject]
          );
          threadId = threadRows[0]?.id ?? null;
        }
        if (threadId) {
          await query(
            `INSERT INTO public.email_messages (thread_id, message_id_header, direction, body_text, body_html, sent_at, status)
             VALUES ($1, $2, 'outbound', $3, $4, now(), 'sent')`,
            [
              threadId,
              messageId,
              buildEmailText({ body: bodyText, cta, signature, footer: { text: '', html: '' } }),
              mailHtml || '',
            ]
          );
        }

        const nextStep = steps.find((s) => s.step_order === stepOrder + 1);
        if (nextStep) {
          await query(
            `UPDATE public.campaign_leads
             SET current_step = $1, next_send_at = now() + make_interval(days => $2)
             WHERE id = $3`,
            [stepOrder, Math.max(1, nextStep.delay_days || 1), cl.id]
          );
        } else {
          await query(
            'UPDATE public.campaign_leads SET current_step = $1, is_completed = true WHERE id = $2',
            [stepOrder, cl.id]
          );
        }
        sentCount++;
      }
    }

    return NextResponse.json({ success: true, sentCount, errors });
  } catch (err) {
    console.error('Cron send-batch error:', err);
    return NextResponse.json({ error: 'Cron send-batch failed', sentCount, errors }, { status: 500 });
  }
}

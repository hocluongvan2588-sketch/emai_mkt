import { connection, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { ensureRuntimeSchema } from '@/lib/schema';
import { todayLimitSql } from '@/lib/warmup';

export async function GET() {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  // Luôn đọc dữ liệu mới, không dùng bản dựng sẵn lúc build
  await connection();
  if (!isDatabaseConfigured()) {
    return NextResponse.json({
      configured: false,
      kpis: { totalSent: 0, replyRate: '0.0', interestedCount: 0, onboardedCount: 0 },
      dailyMetrics: [],
      alertAccounts: [],
    });
  }

  try {
    await ensureRuntimeSchema();
    const [sentRows, repliedRows, interestedRows, onboardedRows, alertAccounts] =
      await Promise.all([
        query<{ count: string }>(
          "SELECT count(*)::text AS count FROM public.email_messages WHERE direction = 'outbound'"
        ),
        query<{ count: string }>(
          "SELECT count(*)::text AS count FROM public.email_messages WHERE direction = 'inbound'"
        ),
        query<{ count: string }>(
          "SELECT count(*)::text AS count FROM public.leads WHERE status IN ('interested', 'replied')"
        ),
        query<{ count: string }>(
          "SELECT count(*)::text AS count FROM public.leads WHERE status = 'onboarded_b2b'"
        ),
        query(
          // daily_limit trả về là hạn mức hôm nay (đã tính giai đoạn làm nóng)
          `SELECT id, email, sender_name, status, sent_today, ${todayLimitSql('sa')} AS daily_limit, last_error
           FROM public.sending_accounts sa
           WHERE status = 'error'
              OR (account_type = 'outreach_satellite' AND ${todayLimitSql('sa')} > 0
                  AND sent_today::float / ${todayLimitSql('sa')} >= 0.85)
           ORDER BY updated_at DESC`
        ),
      ]);

    const totalSent = Number(sentRows[0]?.count || 0);
    const totalReplied = Number(repliedRows[0]?.count || 0);
    const replyRate = totalSent > 0 ? ((totalReplied / totalSent) * 100).toFixed(1) : '0.0';

    return NextResponse.json({
      configured: true,
      kpis: {
        totalSent,
        replyRate,
        interestedCount: Number(interestedRows[0]?.count || 0),
        onboardedCount: Number(onboardedRows[0]?.count || 0),
      },
      dailyMetrics: [],
      alertAccounts,
    });
  } catch (err) {
    console.error('Dashboard API error:', err);
    return NextResponse.json({ error: 'Lỗi tải dữ liệu tổng quan' }, { status: 500 });
  }
}

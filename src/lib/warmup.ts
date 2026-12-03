/**
 * Làm nóng hộp thư mới: hạn mức thực tế mỗi ngày bắt đầu thấp rồi tăng dần tới daily_limit,
 * để Gmail/Outlook quen dần với lượng gửi và không đánh dấu thư rác.
 * Ngày 1 gửi 5 email, mỗi ngày sau tăng thêm 2 (hạn mức 30 đạt sau khoảng 2 tuần).
 */
export const WARMUP_START = 5;
export const WARMUP_STEP_PER_DAY = 2;

export interface WarmupState {
  /** Hạn mức áp dụng hôm nay. */
  todayLimit: number;
  /** Ngày thứ mấy kể từ khi bắt đầu làm nóng (bắt đầu từ 1). */
  day: number;
  /** Đang trong giai đoạn làm nóng (hạn mức hôm nay còn thấp hơn hạn mức đã đặt). */
  warming: boolean;
  /** Số ngày còn lại để đạt hạn mức đầy đủ. */
  daysLeft: number;
}

export function warmupState(
  dailyLimit: number,
  warmupEnabled: boolean,
  startedAt: string | Date | null | undefined,
  now: Date = new Date()
): WarmupState {
  if (!warmupEnabled || !startedAt) return { todayLimit: dailyLimit, day: 0, warming: false, daysLeft: 0 };
  const elapsedDays = Math.max(0, Math.floor((now.getTime() - new Date(startedAt).getTime()) / 86_400_000));
  const ramp = WARMUP_START + WARMUP_STEP_PER_DAY * elapsedDays;
  const todayLimit = Math.min(dailyLimit, ramp);
  const daysLeft = Math.max(0, Math.ceil((dailyLimit - WARMUP_START) / WARMUP_STEP_PER_DAY) - elapsedDays);
  return { todayLimit, day: elapsedDays + 1, warming: todayLimit < dailyLimit, daysLeft };
}

/** Biểu thức SQL tính hạn mức hôm nay của hộp thư (alias là tên bảng sending_accounts trong câu truy vấn). */
export function todayLimitSql(alias: string): string {
  return `(CASE WHEN ${alias}.warmup_enabled AND ${alias}.warmup_started_at IS NOT NULL
    THEN LEAST(${alias}.daily_limit, ${WARMUP_START} + ${WARMUP_STEP_PER_DAY} *
      GREATEST(0, floor(extract(epoch FROM (now() - ${alias}.warmup_started_at)) / 86400))::int)
    ELSE ${alias}.daily_limit END)`;
}

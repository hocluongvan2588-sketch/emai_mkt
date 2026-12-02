export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MAX_LEADS_PER_CAMPAIGN = 20000;

export function uuidList(value: unknown, max = MAX_LEADS_PER_CAMPAIGN): string[] {
  if (!Array.isArray(value)) return [];
  const ids = value.filter((v): v is string => typeof v === 'string' && UUID_RE.test(v));
  return Array.from(new Set(ids)).slice(0, max);
}

/** Gắn khách hàng vào chiến dịch, bỏ qua khách đã có trong chiến dịch hoặc đã lỗi mail / hủy nhận. */
export const INSERT_CAMPAIGN_LEADS_SQL = `
  INSERT INTO public.campaign_leads (campaign_id, lead_id, current_step, next_send_at)
  SELECT $1, l.id, 0, now()
  FROM public.leads l
  WHERE l.id = ANY($2::uuid[]) AND l.status NOT IN ('bounced', 'unsubscribed')
  ON CONFLICT (campaign_id, lead_id) DO NOTHING
  RETURNING id`;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

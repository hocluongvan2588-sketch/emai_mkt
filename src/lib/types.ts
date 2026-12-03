export type EmailProvider = 'google' | 'microsoft' | 'smtp_custom' | 'resend_ses';
export type AccountType = 'outreach_satellite' | 'transactional_main';
export type AccountStatus = 'active' | 'paused' | 'error';

export type LeadRoleType = 'buyer' | 'supplier';
export type LeadStatus =
  | 'new'
  | 'contacted'
  | 'replied'
  | 'interested'
  | 'onboarded_b2b'
  | 'bounced'
  | 'unsubscribed';

export type CampaignTargetType = 'buyer' | 'supplier' | 'mixed';
export type CampaignStatus = 'draft' | 'active' | 'paused' | 'completed';
export type ThreadSentiment = 'positive' | 'neutral' | 'negative' | 'none';
export type MessageDirection = 'outbound' | 'inbound';
export type MessageStatus = 'queued' | 'sent' | 'failed' | 'bounced';

export interface SendingAccount {
  id: string;
  email: string;
  sender_name: string;
  provider: EmailProvider;
  account_type: AccountType;
  smtp_host?: string | null;
  smtp_port?: number | null;
  smtp_user?: string | null;
  smtp_pass_encrypted?: string | null;
  imap_host?: string | null;
  imap_port?: number | null;
  daily_limit: number;
  sent_today: number;
  warmup_enabled: boolean;
  warmup_started_at?: string | null;
  /** Hạn mức áp dụng hôm nay (đã tính giai đoạn làm nóng). */
  today_limit?: number;
  health_score: number;
  status: AccountStatus;
  last_error?: string | null;
  signature?: string;
  created_at?: string;
}

export interface Lead {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  company_name: string;
  role_type: LeadRoleType;
  country: string;
  timezone: string;
  hs_code: string;
  product_category: string;
  customs_note: string;
  status: LeadStatus;
  last_clicked_at?: string | null;
  tags: string[];
  created_at?: string;
}

export interface CampaignStep {
  id: string;
  campaign_id: string;
  step_order: number;
  delay_days: number;
  subject_template: string;
  body_template: string;
}

export interface Campaign {
  id: string;
  name: string;
  target_type: CampaignTargetType;
  status: CampaignStatus;
  sending_account_ids: string[];
  schedule_days: number[];
  start_hour: number;
  end_hour: number;
  target_timezone: string;
  min_delay_seconds: number;
  max_delay_seconds: number;
  stop_on_reply: boolean;
  plain_text_only: boolean;
  cta_text?: string | null;
  cta_url?: string | null;
  steps?: CampaignStep[];
  leads_count?: number;
  sent_count?: number;
  replied_count?: number;
  clicked_count?: number;
  created_at?: string;
}

export interface EmailMessage {
  id: string;
  thread_id: string;
  message_id_header?: string | null;
  direction: MessageDirection;
  body_text: string;
  body_html?: string | null;
  sent_at: string;
  status: MessageStatus;
}

export interface EmailThread {
  id: string;
  lead_id: string;
  campaign_id?: string | null;
  sending_account_id: string;
  subject: string;
  last_message_at: string;
  is_read: boolean;
  sentiment: ThreadSentiment;
  lead?: Lead;
  sending_account?: SendingAccount;
  messages?: EmailMessage[];
}

export interface DailyMetric {
  date: string;
  buyer_sent: number;
  supplier_sent: number;
  buyer_replied: number;
  supplier_replied: number;
}

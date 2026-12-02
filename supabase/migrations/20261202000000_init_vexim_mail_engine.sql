-- Vexim Mail Engine - Supabase PostgreSQL Schema
-- Includes tables, enums, indexes, RLS policies, and Realtime setup

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. ENUMS
DO $$ BEGIN
  CREATE TYPE email_provider AS ENUM ('google', 'microsoft', 'smtp_custom', 'resend_ses');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE account_type AS ENUM ('outreach_satellite', 'transactional_main');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE account_status AS ENUM ('active', 'paused', 'error');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE lead_role_type AS ENUM ('buyer', 'supplier');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE lead_status AS ENUM ('new', 'contacted', 'replied', 'interested', 'onboarded_b2b', 'bounced', 'unsubscribed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE campaign_target_type AS ENUM ('buyer', 'supplier', 'mixed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE campaign_status AS ENUM ('draft', 'active', 'paused', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE thread_sentiment AS ENUM ('positive', 'neutral', 'negative', 'none');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE message_direction AS ENUM ('outbound', 'inbound');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE message_status AS ENUM ('queued', 'sent', 'failed', 'bounced');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. TABLES

-- 2.1 sending_accounts
CREATE TABLE IF NOT EXISTS public.sending_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  sender_name text NOT NULL,
  provider email_provider NOT NULL DEFAULT 'google',
  account_type account_type NOT NULL DEFAULT 'outreach_satellite',
  smtp_host text,
  smtp_port integer DEFAULT 587,
  smtp_user text,
  smtp_pass_encrypted text,
  imap_host text,
  imap_port integer DEFAULT 993,
  daily_limit integer NOT NULL DEFAULT 30,
  sent_today integer NOT NULL DEFAULT 0,
  warmup_enabled boolean NOT NULL DEFAULT true,
  health_score integer NOT NULL DEFAULT 100 CHECK (health_score >= 0 AND health_score <= 100),
  status account_status NOT NULL DEFAULT 'active',
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.2 leads
CREATE TABLE IF NOT EXISTS public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  first_name text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT '',
  company_name text NOT NULL DEFAULT '',
  role_type lead_role_type NOT NULL DEFAULT 'buyer',
  country text NOT NULL DEFAULT 'US',
  timezone text NOT NULL DEFAULT 'America/New_York',
  hs_code text DEFAULT '',
  product_category text DEFAULT '',
  customs_note text DEFAULT '',
  status lead_status NOT NULL DEFAULT 'new',
  tags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.3 campaigns
CREATE TABLE IF NOT EXISTS public.campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  target_type campaign_target_type NOT NULL DEFAULT 'buyer',
  status campaign_status NOT NULL DEFAULT 'draft',
  sending_account_ids uuid[] NOT NULL DEFAULT '{}',
  schedule_days integer[] NOT NULL DEFAULT '{1,2,3,4,5}',
  start_hour integer NOT NULL DEFAULT 8 CHECK (start_hour >= 0 AND start_hour <= 23),
  end_hour integer NOT NULL DEFAULT 17 CHECK (end_hour >= 0 AND end_hour <= 23),
  target_timezone text NOT NULL DEFAULT 'America/New_York',
  min_delay_seconds integer NOT NULL DEFAULT 240,
  max_delay_seconds integer NOT NULL DEFAULT 600,
  stop_on_reply boolean NOT NULL DEFAULT true,
  plain_text_only boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2.4 campaign_steps
CREATE TABLE IF NOT EXISTS public.campaign_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  step_order integer NOT NULL CHECK (step_order >= 1),
  delay_days integer NOT NULL DEFAULT 0 CHECK (delay_days >= 0),
  subject_template text NOT NULL,
  body_template text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, step_order)
);

-- 2.5 campaign_leads (tracks each lead's progress in a campaign)
CREATE TABLE IF NOT EXISTS public.campaign_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL REFERENCES public.campaigns(id) ON DELETE CASCADE,
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  current_step integer NOT NULL DEFAULT 0,
  next_send_at timestamptz DEFAULT now(),
  is_completed boolean NOT NULL DEFAULT false,
  stopped_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (campaign_id, lead_id)
);

-- 2.6 email_threads
CREATE TABLE IF NOT EXISTS public.email_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  campaign_id uuid REFERENCES public.campaigns(id) ON DELETE SET NULL,
  sending_account_id uuid NOT NULL REFERENCES public.sending_accounts(id) ON DELETE CASCADE,
  subject text NOT NULL DEFAULT '',
  last_message_at timestamptz NOT NULL DEFAULT now(),
  is_read boolean NOT NULL DEFAULT false,
  sentiment thread_sentiment NOT NULL DEFAULT 'none',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2.7 email_messages
CREATE TABLE IF NOT EXISTS public.email_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.email_threads(id) ON DELETE CASCADE,
  message_id_header text,
  direction message_direction NOT NULL,
  body_text text NOT NULL DEFAULT '',
  body_html text DEFAULT '',
  sent_at timestamptz NOT NULL DEFAULT now(),
  status message_status NOT NULL DEFAULT 'queued'
);

-- 3. INDEXES
CREATE INDEX IF NOT EXISTS idx_leads_status ON public.leads(status);
CREATE INDEX IF NOT EXISTS idx_leads_role_type ON public.leads(role_type);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON public.campaigns(status);
CREATE INDEX IF NOT EXISTS idx_campaign_leads_next_send ON public.campaign_leads(campaign_id, is_completed, next_send_at);
CREATE INDEX IF NOT EXISTS idx_email_threads_last_msg ON public.email_threads(last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_messages_thread_id ON public.email_messages(thread_id, sent_at ASC);

-- 4. UPDATED_AT TRIGGER
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sending_accounts_updated_at ON public.sending_accounts;
CREATE TRIGGER trg_sending_accounts_updated_at
  BEFORE UPDATE ON public.sending_accounts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_leads_updated_at ON public.leads;
CREATE TRIGGER trg_leads_updated_at
  BEFORE UPDATE ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_campaigns_updated_at ON public.campaigns;
CREATE TRIGGER trg_campaigns_updated_at
  BEFORE UPDATE ON public.campaigns
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. ROW LEVEL SECURITY (RLS)
ALTER TABLE public.sending_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.campaign_leads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_messages ENABLE ROW LEVEL SECURITY;

-- Authenticated users (Vexim internal team) full access
CREATE POLICY "Authenticated full access on sending_accounts" ON public.sending_accounts
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Authenticated full access on leads" ON public.leads
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Authenticated full access on campaigns" ON public.campaigns
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Authenticated full access on campaign_steps" ON public.campaign_steps
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Authenticated full access on campaign_leads" ON public.campaign_leads
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Authenticated full access on email_threads" ON public.email_threads
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Authenticated full access on email_messages" ON public.email_messages
  FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 6. REALTIME PUBLICATION FOR MASTER INBOX
ALTER PUBLICATION supabase_realtime ADD TABLE public.email_threads;
ALTER PUBLICATION supabase_realtime ADD TABLE public.email_messages;

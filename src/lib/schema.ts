import { getPool } from '@/lib/db';

const globalForSchema = globalThis as unknown as { veximSchemaReady?: Promise<void> };

/**
 * Bổ sung bảng và chỉ mục mới cho database đã tạo từ bản neon_init.sql cũ.
 * Chạy một lần cho mỗi tiến trình, các lệnh đều an toàn khi chạy lại.
 */
export function ensureRuntimeSchema(): Promise<void> {
  const pool = getPool();
  if (!pool) return Promise.resolve();
  if (!globalForSchema.veximSchemaReady) {
    globalForSchema.veximSchemaReady = pool
      .query(
        `ALTER TABLE public.sending_accounts ADD COLUMN IF NOT EXISTS warmup_started_at timestamptz;
         -- Hộp thư có từ trước: tính ngày làm nóng từ lúc được thêm vào hệ thống
         UPDATE public.sending_accounts SET warmup_started_at = created_at WHERE warmup_started_at IS NULL;
         ALTER TABLE public.sending_accounts ALTER COLUMN warmup_started_at SET DEFAULT now();
         CREATE INDEX IF NOT EXISTS idx_email_messages_message_id ON public.email_messages(message_id_header);
         CREATE TABLE IF NOT EXISTS public.b2b_invites (
           id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
           token_hash text NOT NULL UNIQUE,
           lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
           email text NOT NULL,
           role_type lead_role_type NOT NULL,
           company_name text,
           created_by uuid,
           expires_at timestamptz NOT NULL,
           used_at timestamptz,
           created_at timestamptz NOT NULL DEFAULT now()
         );
         CREATE INDEX IF NOT EXISTS idx_b2b_invites_lead ON public.b2b_invites(lead_id);
         -- Chữ ký dạng chữ gắn cuối email của từng hộp thư
         ALTER TABLE public.sending_accounts ADD COLUMN IF NOT EXISTS signature text NOT NULL DEFAULT '';
         -- Nút bấm trong email mở đầu (kiểu "chữ + nút bấm")
         ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS cta_text text;
         ALTER TABLE public.campaigns ADD COLUMN IF NOT EXISTS cta_url text;
         -- Theo dõi khách bấm link
         ALTER TABLE public.campaign_leads ADD COLUMN IF NOT EXISTS clicked_at timestamptz;
         ALTER TABLE public.campaign_leads ADD COLUMN IF NOT EXISTS click_count integer NOT NULL DEFAULT 0;
         ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS last_clicked_at timestamptz;`
      )
      .then(() => undefined)
      .catch((err) => {
        globalForSchema.veximSchemaReady = undefined;
        throw err;
      });
  }
  return globalForSchema.veximSchemaReady;
}

import { connection, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';

export async function GET() {
  // Luôn đọc dữ liệu mới, không dùng bản dựng sẵn lúc build
  await connection();
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ threads: [] });
  }
  try {
    const threads = await query<{
      id: string;
      lead_id: string;
      campaign_id: string | null;
      sending_account_id: string;
      subject: string;
      last_message_at: string;
      is_read: boolean;
      sentiment: string;
      lead_email: string;
      lead_first_name: string;
      lead_last_name: string;
      lead_company_name: string;
      lead_role_type: string;
      lead_country: string;
      lead_hs_code: string;
      lead_product_category: string;
      lead_customs_note: string;
      lead_status: string;
      account_email: string;
      account_sender_name: string;
    }>(
      `SELECT t.*,
              l.email AS lead_email, l.first_name AS lead_first_name, l.last_name AS lead_last_name,
              l.company_name AS lead_company_name, l.role_type AS lead_role_type,
              l.country AS lead_country, l.hs_code AS lead_hs_code,
              l.product_category AS lead_product_category, l.customs_note AS lead_customs_note,
              l.status AS lead_status,
              a.email AS account_email, a.sender_name AS account_sender_name
       FROM public.email_threads t
       LEFT JOIN public.leads l ON l.id = t.lead_id
       LEFT JOIN public.sending_accounts a ON a.id = t.sending_account_id
       ORDER BY t.last_message_at DESC
       LIMIT 100`
    );

    const messages = await query<{
      id: string;
      thread_id: string;
      direction: string;
      body_text: string;
      sent_at: string;
      status: string;
    }>('SELECT id, thread_id, direction, body_text, sent_at, status FROM public.email_messages ORDER BY sent_at ASC');

    const formatted = threads.map((t) => ({
      id: t.id,
      lead_id: t.lead_id,
      campaign_id: t.campaign_id,
      sending_account_id: t.sending_account_id,
      subject: t.subject,
      last_message_at: t.last_message_at,
      is_read: t.is_read,
      sentiment: t.sentiment,
      lead: {
        id: t.lead_id,
        email: t.lead_email,
        first_name: t.lead_first_name,
        last_name: t.lead_last_name,
        company_name: t.lead_company_name,
        role_type: t.lead_role_type,
        country: t.lead_country,
        hs_code: t.lead_hs_code,
        product_category: t.lead_product_category,
        customs_note: t.lead_customs_note,
        status: t.lead_status,
      },
      sending_account: {
        id: t.sending_account_id,
        email: t.account_email,
        sender_name: t.account_sender_name,
      },
      messages: messages.filter((m) => m.thread_id === t.id),
    }));

    return NextResponse.json({ threads: formatted });
  } catch (err) {
    console.error('GET /api/inbox error:', err);
    return NextResponse.json({ error: 'Lỗi tải hộp thư tập trung' }, { status: 500 });
  }
}

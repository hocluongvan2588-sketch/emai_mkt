import { NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';

export async function GET() {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ leads: [] });
  }
  try {
    const leads = await query(
      'SELECT * FROM public.leads ORDER BY created_at DESC LIMIT 500'
    );
    return NextResponse.json({ leads });
  } catch (err) {
    console.error('GET /api/leads error:', err);
    return NextResponse.json({ error: 'Lỗi tải danh bạ khách hàng' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }
  try {
    const body = await req.json();
    const rows = await query(
      `INSERT INTO public.leads (email, first_name, last_name, company_name, role_type, country, hs_code, product_category, customs_note)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (email) DO UPDATE SET
         company_name = EXCLUDED.company_name,
         hs_code = EXCLUDED.hs_code
       RETURNING *`,
      [
        body.email,
        body.first_name || '',
        body.last_name || '',
        body.company_name || '',
        body.role_type || 'buyer',
        body.country || 'US',
        body.hs_code || '',
        body.product_category || '',
        body.customs_note || '',
      ]
    );
    return NextResponse.json({ success: true, lead: rows[0] });
  } catch (err) {
    console.error('POST /api/leads error:', err);
    return NextResponse.json({ error: 'Lỗi thêm khách hàng' }, { status: 500 });
  }
}

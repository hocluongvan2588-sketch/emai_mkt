import { NextRequest, NextResponse } from 'next/server';
import { readUnsubscribeToken, unsubscribeLead } from '@/lib/unsubscribe';

/**
 * POST: hủy nhận. Dùng cho nút "Unsubscribe" của Gmail/Outlook (RFC 8058, token trong ?t=)
 * và cho trang xác nhận /u/[token] (token trong body JSON).
 * GET: chuyển sang trang xác nhận, không hủy ngay vì máy quét link có thể tự mở link.
 */
export async function POST(req: NextRequest) {
  let token = req.nextUrl.searchParams.get('t') || '';
  if (!token && req.headers.get('content-type')?.includes('application/json')) {
    try {
      const body = await req.json();
      if (typeof body.token === 'string') token = body.token;
    } catch {
      // bỏ qua, xử lý như token rỗng
    }
  }
  const leadId = readUnsubscribeToken(token);
  if (!leadId) return NextResponse.json({ error: 'invalid_link' }, { status: 400 });
  try {
    const ok = await unsubscribeLead(leadId);
    if (!ok) return NextResponse.json({ error: 'not_found' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('Unsubscribe error:', err);
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('t') || '';
  return NextResponse.redirect(new URL(`/u/${encodeURIComponent(token)}`, req.nextUrl.origin));
}

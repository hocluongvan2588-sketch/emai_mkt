import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { COOKIE_NAME, verifySessionToken } from '@/lib/session-token';

/**
 * Chặn mọi API khi chưa đăng nhập. Các route dưới đây tự kiểm tra quyền theo cách riêng
 * (mã bí mật của cron, mã ký trong link hủy nhận, khóa dùng chung với sàn B2B...).
 */
const PUBLIC_API = [
  '/api/auth/login',
  '/api/auth/logout',
  '/api/auth/register',
  '/api/health',
  '/api/unsubscribe',
  '/api/invites/verify',
];
const PUBLIC_PREFIX = ['/api/cron/'];

/** Route mà máy chủ sàn B2B được gọi bằng khóa B2B_PLATFORM_SECRET. */
const PLATFORM_API = ['/api/email/transactional'];

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname.replace(/\/+$/, '') || '/';
  if (PUBLIC_API.includes(path) || PUBLIC_PREFIX.some((p) => path.startsWith(p))) {
    return NextResponse.next();
  }

  if (PLATFORM_API.includes(path)) {
    const secret = process.env.B2B_PLATFORM_SECRET;
    const bearer = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
    if (secret && bearer && safeEqual(bearer, secret)) return NextResponse.next();
  }

  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token || !verifySessionToken(token)) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập lại' }, { status: 401 });
  }
  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};

import crypto from 'crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';
import {
  COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  signSessionToken,
  verifySessionToken,
  type SessionUser,
  type UserRole,
} from '@/lib/session-token';

export type { SessionUser, UserRole };
export { COOKIE_NAME, signSessionToken, verifySessionToken };

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

/**
 * Người dùng của phiên hiện tại. Thông tin (đặc biệt là vai trò) được đọc lại từ database,
 * nên tài khoản bị xóa hoặc bị hạ quyền sẽ mất quyền ngay, không phải chờ cookie hết hạn.
 */
export async function getSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const fromToken = verifySessionToken(token);
  if (!fromToken) return null;
  if (!isDatabaseConfigured()) return fromToken;
  try {
    const rows = await query<SessionUser>(
      'SELECT id, email, full_name, role FROM public.vexim_users WHERE id = $1 LIMIT 1',
      [fromToken.id]
    );
    return rows[0] ?? null;
  } catch {
    return null;
  }
}

/** Gắn cookie phiên đăng nhập vào response. */
export function setSessionCookie(res: NextResponse, user: SessionUser): void {
  res.cookies.set(COOKIE_NAME, signSessionToken(user), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

/** Trả về người dùng nếu là admin, ngược lại trả về response lỗi để route trả ngay. */
export async function requireAdmin(): Promise<SessionUser | NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Vui lòng đăng nhập lại' }, { status: 401 });
  if (user.role !== 'admin') {
    return NextResponse.json({ error: 'Chỉ Quản trị viên mới thực hiện được thao tác này' }, { status: 403 });
  }
  return user;
}

/** Trả về người dùng đã đăng nhập, ngược lại trả về response 401. */
export async function requireUser(): Promise<SessionUser | NextResponse> {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Vui lòng đăng nhập lại' }, { status: 401 });
  return user;
}

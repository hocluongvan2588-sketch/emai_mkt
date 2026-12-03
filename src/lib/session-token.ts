import crypto from 'crypto';

export type UserRole = 'admin' | 'operator';

export interface SessionUser {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
}

export const COOKIE_NAME = 'vexim_session';
/** Phiên đăng nhập có hiệu lực 7 ngày. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

export function getAuthSecret(): string {
  return process.env.AUTH_SECRET || process.env.ENCRYPTION_KEY || 'vexim-dev-auth-secret-key';
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', getAuthSecret()).update(payload).digest('base64url');
}

export function signSessionToken(user: SessionUser): string {
  const body = {
    id: user.id,
    email: user.email,
    full_name: user.full_name,
    role: user.role,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const payload = Buffer.from(JSON.stringify(body)).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/** Kiểm tra chữ ký và hạn dùng. Token cũ không có hạn dùng bị coi là hết hạn. */
export function verifySessionToken(token: string): SessionUser | null {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return null;
    const expected = Buffer.from(sign(payload));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof data.exp !== 'number' || data.exp * 1000 < Date.now()) return null;
    if (!data.id || !data.email) return null;
    return {
      id: data.id,
      email: data.email,
      full_name: data.full_name,
      role: data.role === 'admin' ? 'admin' : 'operator',
    };
  } catch {
    return null;
  }
}

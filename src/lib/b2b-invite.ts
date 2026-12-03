import crypto from 'crypto';

export const INVITE_TTL_HOURS = 72;

export function createInviteToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  return { token, hash: hashInviteToken(token) };
}

/** Chỉ lưu mã băm, nên lộ database cũng không dùng được link mời. */
export function hashInviteToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function b2bPlatformUrl(): string {
  return (process.env.NEXT_PUBLIC_B2B_PLATFORM_URL || 'https://b2b.vexim.vn').replace(/\/+$/, '');
}

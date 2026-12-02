import { NextRequest, NextResponse } from 'next/server';
import { ensureAuthTable, isDatabaseConfigured, query } from '@/lib/db';
import { setSessionCookie, UserRole, verifyPassword } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const { email, password } = await req.json();
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return NextResponse.json({ error: 'Vui lòng nhập Email và Mật khẩu' }, { status: 400 });
    }

    if (!isDatabaseConfigured()) {
      return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL của Neon trên server' }, { status: 500 });
    }

    await ensureAuthTable();

    const rows = await query<{
      id: string;
      email: string;
      full_name: string;
      password_hash: string;
      role: UserRole;
    }>('SELECT id, email, full_name, password_hash, role FROM public.vexim_users WHERE email = $1 LIMIT 1', [
      email.toLowerCase().trim(),
    ]);

    const user = rows[0];
    if (!user || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json({ error: 'Email hoặc mật khẩu không chính xác' }, { status: 401 });
    }

    const sessionUser = { id: user.id, email: user.email, full_name: user.full_name, role: user.role };
    const res = NextResponse.json({ success: true, user: sessionUser });
    setSessionCookie(res, sessionUser);
    return res;
  } catch (err) {
    console.error('Login error:', err);
    return NextResponse.json({ error: 'Lỗi hệ thống khi đăng nhập' }, { status: 500 });
  }
}

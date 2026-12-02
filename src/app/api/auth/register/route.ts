import { NextRequest, NextResponse } from 'next/server';
import { ensureAuthTable, isDatabaseConfigured, query } from '@/lib/db';
import { COOKIE_NAME, hashPassword, signSessionToken, UserRole } from '@/lib/auth';

export async function POST(req: NextRequest) {
  try {
    const { email, full_name, password, role } = await req.json();
    if (!email || !full_name || !password) {
      return NextResponse.json(
        { error: 'Vui lòng nhập đầy đủ Email, Họ tên và Mật khẩu' },
        { status: 400 }
      );
    }

    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        { error: 'Chưa cấu hình DATABASE_URL của Neon trên server' },
        { status: 500 }
      );
    }

    await ensureAuthTable();

    const existing = await query<{ id: string }>(
      'SELECT id FROM public.vexim_users WHERE email = $1 LIMIT 1',
      [email.toLowerCase().trim()]
    );
    if (existing.length > 0) {
      return NextResponse.json({ error: 'Email này đã được đăng ký' }, { status: 409 });
    }

    // Nếu chưa có admin nào trong hệ thống, tài khoản đầu tiên mặc định là admin
    const adminCheck = await query<{ count: string }>(
      "SELECT count(*)::text AS count FROM public.vexim_users WHERE role = 'admin'"
    );
    const hasAdmin = Number(adminCheck[0]?.count || 0) > 0;
    const assignedRole: UserRole = !hasAdmin
      ? 'admin'
      : role === 'admin'
        ? 'admin'
        : 'operator';

    const passwordHash = hashPassword(password);
    const rows = await query<{ id: string; email: string; full_name: string; role: UserRole }>(
      `INSERT INTO public.vexim_users (email, full_name, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, email, full_name, role`,
      [email.toLowerCase().trim(), full_name.trim(), passwordHash, assignedRole]
    );

    const user = rows[0];
    const token = signSessionToken(user);
    const res = NextResponse.json({ success: true, user });
    res.cookies.set(COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch (err) {
    console.error('Register error:', err);
    return NextResponse.json({ error: 'Lỗi hệ thống khi đăng ký' }, { status: 500 });
  }
}

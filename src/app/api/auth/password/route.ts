import { NextRequest, NextResponse } from 'next/server';
import { query } from '@/lib/db';
import { getSessionUser, hashPassword, verifyPassword } from '@/lib/auth';

/** Người dùng tự đổi mật khẩu của mình. */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: 'Vui lòng đăng nhập lại' }, { status: 401 });
  try {
    const { current_password, new_password } = await req.json();
    if (typeof current_password !== 'string' || typeof new_password !== 'string') {
      return NextResponse.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 });
    }
    if (new_password.length < 8) {
      return NextResponse.json({ error: 'Mật khẩu mới cần tối thiểu 8 ký tự' }, { status: 400 });
    }
    const rows = await query<{ password_hash: string }>(
      'SELECT password_hash FROM public.vexim_users WHERE id = $1',
      [user.id]
    );
    if (!rows[0] || !verifyPassword(current_password, rows[0].password_hash)) {
      return NextResponse.json({ error: 'Mật khẩu hiện tại không đúng' }, { status: 400 });
    }
    await query('UPDATE public.vexim_users SET password_hash = $1 WHERE id = $2', [
      hashPassword(new_password),
      user.id,
    ]);
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error('POST /api/auth/password error:', err);
    return NextResponse.json({ error: 'Lỗi đổi mật khẩu' }, { status: 500 });
  }
}

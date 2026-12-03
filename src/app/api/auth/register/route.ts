import { connection, NextRequest, NextResponse } from 'next/server';
import { ensureAuthTable, getPool, isDatabaseConfigured, query } from '@/lib/db';
import { hashPassword, setSessionCookie, type SessionUser } from '@/lib/auth';
import { isValidEmail } from '@/lib/lead-import';

/**
 * Đăng ký công khai chỉ dùng để tạo tài khoản Admin đầu tiên khi hệ thống còn trống.
 * Sau đó, chỉ Admin tạo thêm tài khoản trong trang Quản lý người dùng.
 */
async function hasAnyUser(): Promise<boolean> {
  await ensureAuthTable();
  const rows = await query<{ exists: boolean }>('SELECT EXISTS (SELECT 1 FROM public.vexim_users) AS exists');
  return Boolean(rows[0]?.exists);
}

export async function GET() {
  await connection();
  if (!isDatabaseConfigured()) return NextResponse.json({ open: false });
  try {
    return NextResponse.json({ open: !(await hasAnyUser()) });
  } catch {
    return NextResponse.json({ open: false });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { email, full_name, password } = await req.json();
    if (typeof email !== 'string' || typeof full_name !== 'string' || typeof password !== 'string') {
      return NextResponse.json({ error: 'Vui lòng nhập đầy đủ Email, Họ tên và Mật khẩu' }, { status: 400 });
    }
    const cleanEmail = email.toLowerCase().trim();
    if (!isValidEmail(cleanEmail) || !full_name.trim()) {
      return NextResponse.json({ error: 'Email hoặc họ tên không hợp lệ' }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: 'Mật khẩu cần tối thiểu 8 ký tự' }, { status: 400 });
    }

    const pool = getPool();
    if (!pool) {
      return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL của Neon trên server' }, { status: 500 });
    }
    await ensureAuthTable();

    // Khóa bảng trong giao dịch để hai yêu cầu đồng thời không cùng tạo được admin đầu tiên
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('LOCK TABLE public.vexim_users IN EXCLUSIVE MODE');
      const count = await client.query('SELECT 1 FROM public.vexim_users LIMIT 1');
      if ((count.rowCount ?? 0) > 0) {
        await client.query('ROLLBACK');
        return NextResponse.json(
          { error: 'Hệ thống đã có tài khoản. Liên hệ Quản trị viên để được cấp tài khoản.' },
          { status: 403 }
        );
      }
      const rows = await client.query<SessionUser>(
        `INSERT INTO public.vexim_users (email, full_name, password_hash, role)
         VALUES ($1, $2, $3, 'admin')
         RETURNING id, email, full_name, role`,
        [cleanEmail, full_name.trim().slice(0, 200), hashPassword(password)]
      );
      await client.query('COMMIT');
      const user = rows.rows[0];
      const res = NextResponse.json({ success: true, user });
      setSessionCookie(res, user);
      return res;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  } catch (err) {
    console.error('Register error:', err);
    return NextResponse.json({ error: 'Lỗi hệ thống khi đăng ký' }, { status: 500 });
  }
}

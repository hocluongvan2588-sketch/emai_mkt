import { connection, NextRequest, NextResponse } from 'next/server';
import { ensureAuthTable, getPool, query } from '@/lib/db';
import { hashPassword, requireAdmin } from '@/lib/auth';
import { isValidEmail } from '@/lib/lead-import';
import { isUuid } from '@/lib/campaign-leads';

const ROLES = ['admin', 'operator'] as const;

export async function GET() {
  await connection();
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;
  await ensureAuthTable();
  const users = await query(
    'SELECT id, email, full_name, role, created_at FROM public.vexim_users ORDER BY created_at ASC'
  );
  return NextResponse.json({ users, me: admin.id });
}

/** Admin tạo tài khoản mới với mật khẩu tạm. */
export async function POST(req: NextRequest) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;
  try {
    const { email, full_name, password, role } = await req.json();
    const cleanEmail = typeof email === 'string' ? email.toLowerCase().trim() : '';
    const name = typeof full_name === 'string' ? full_name.trim() : '';
    if (!isValidEmail(cleanEmail) || !name) {
      return NextResponse.json({ error: 'Email hoặc họ tên không hợp lệ' }, { status: 400 });
    }
    if (typeof password !== 'string' || password.length < 8) {
      return NextResponse.json({ error: 'Mật khẩu tạm cần tối thiểu 8 ký tự' }, { status: 400 });
    }
    const assignedRole = ROLES.includes(role) ? role : 'operator';
    await ensureAuthTable();
    const rows = await query(
      `INSERT INTO public.vexim_users (email, full_name, password_hash, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING
       RETURNING id, email, full_name, role, created_at`,
      [cleanEmail, name.slice(0, 200), hashPassword(password), assignedRole]
    );
    if (rows.length === 0) {
      return NextResponse.json({ error: 'Email này đã có tài khoản' }, { status: 409 });
    }
    return NextResponse.json({ success: true, user: rows[0] });
  } catch (err) {
    console.error('POST /api/users error:', err);
    return NextResponse.json({ error: 'Lỗi tạo tài khoản' }, { status: 500 });
  }
}

/** Đổi vai trò hoặc đặt lại mật khẩu cho một tài khoản. */
export async function PATCH(req: NextRequest) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;
  const pool = getPool();
  if (!pool) return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  try {
    const { id, role, password } = await req.json();
    if (!isUuid(id)) return NextResponse.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 });

    if (password !== undefined) {
      if (typeof password !== 'string' || password.length < 8) {
        return NextResponse.json({ error: 'Mật khẩu tạm cần tối thiểu 8 ký tự' }, { status: 400 });
      }
      const res = await pool.query('UPDATE public.vexim_users SET password_hash = $1 WHERE id = $2', [
        hashPassword(password),
        id,
      ]);
      if (res.rowCount === 0) return NextResponse.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });
    }

    if (role !== undefined) {
      if (!ROLES.includes(role)) return NextResponse.json({ error: 'Vai trò không hợp lệ' }, { status: 400 });
      if (role === 'operator') {
        const left = await pool.query(
          "SELECT 1 FROM public.vexim_users WHERE role = 'admin' AND id <> $1 LIMIT 1",
          [id]
        );
        if (left.rowCount === 0) {
          return NextResponse.json({ error: 'Hệ thống cần giữ lại ít nhất một Admin' }, { status: 400 });
        }
      }
      await pool.query('UPDATE public.vexim_users SET role = $1 WHERE id = $2', [role, id]);
    }

    const rows = await pool.query(
      'SELECT id, email, full_name, role, created_at FROM public.vexim_users WHERE id = $1',
      [id]
    );
    if (rows.rowCount === 0) return NextResponse.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });
    return NextResponse.json({ success: true, user: rows.rows[0] });
  } catch (err) {
    console.error('PATCH /api/users error:', err);
    return NextResponse.json({ error: 'Lỗi cập nhật tài khoản' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const admin = await requireAdmin();
  if (admin instanceof NextResponse) return admin;
  const id = req.nextUrl.searchParams.get('id');
  if (!isUuid(id)) return NextResponse.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 });
  if (id === admin.id) {
    return NextResponse.json({ error: 'Không thể tự xóa tài khoản đang đăng nhập' }, { status: 400 });
  }
  const rows = await query('DELETE FROM public.vexim_users WHERE id = $1 RETURNING id', [id]);
  if (rows.length === 0) return NextResponse.json({ error: 'Không tìm thấy tài khoản' }, { status: 404 });
  return NextResponse.json({ success: true });
}

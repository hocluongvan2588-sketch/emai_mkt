import { NextRequest, NextResponse } from 'next/server';
import { getPool, isDatabaseConfigured, query } from '@/lib/db';
import { encryptSecret } from '@/lib/crypto';
import { getSessionUser, requireUser } from '@/lib/auth';
import { ensureRuntimeSchema } from '@/lib/schema';
import { todayLimitSql } from '@/lib/warmup';
import { isUuid } from '@/lib/campaign-leads';
import { IMAP_PORTS, SMTP_PORTS } from '@/lib/mail-test';

/** Chữ ký dạng chữ: tối đa 8 dòng, mỗi dòng tối đa 120 ký tự. */
function cleanSignature(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 8)
    .join('\n');
}

export async function GET() {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ accounts: [] });
  }
  try {
    await ensureRuntimeSchema();
    const accounts = await query(
      `SELECT id, email, sender_name, provider, account_type, smtp_host, smtp_port,
              imap_host, imap_port, daily_limit, sent_today, warmup_enabled, warmup_started_at,
              ${todayLimitSql('sa')} AS today_limit, health_score, status, last_error, signature, created_at
       FROM public.sending_accounts sa
       ORDER BY created_at DESC`
    );
    return NextResponse.json({ accounts });
  } catch (err) {
    console.error('GET /api/accounts error:', err);
    return NextResponse.json({ error: 'Lỗi tải danh sách hộp thư' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Chỉ Quản trị viên (Admin) mới có quyền thêm hộp thư gửi' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const {
      email,
      sender_name,
      provider,
      account_type,
      smtp_host,
      smtp_port,
      smtp_user,
      smtp_password,
      imap_host,
      imap_port,
      daily_limit,
      warmup_enabled,
      signature,
    } = body;

    if (!email || !sender_name) {
      return NextResponse.json(
        { error: 'Vui lòng nhập đầy đủ Email và Tên người gửi' },
        { status: 400 }
      );
    }
    const smtpHost = String(smtp_host || '').trim().toLowerCase();
    const imapHost = String(imap_host || '').trim().toLowerCase();
    const smtpPort = Number(smtp_port) || 587;
    const imapPort = Number(imap_port) || 993;
    if (!smtpHost) {
      return NextResponse.json({ error: 'Chưa nhập máy chủ gửi (SMTP)' }, { status: 400 });
    }
    if (!SMTP_PORTS.includes(smtpPort) || (imapHost && !IMAP_PORTS.includes(imapPort))) {
      return NextResponse.json({ error: 'Cổng máy chủ không hợp lệ' }, { status: 400 });
    }
    const existing = await query('SELECT 1 FROM public.sending_accounts WHERE lower(email) = lower($1)', [
      String(email).trim(),
    ]);
    if (existing.length > 0) {
      return NextResponse.json({ error: 'Hộp thư này đã có trong hệ thống' }, { status: 409 });
    }

    if (!isDatabaseConfigured()) {
      return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
    }

    await ensureRuntimeSchema();
    const encryptedPass = smtp_password ? encryptSecret(smtp_password) : null;
    const rows = await query(
      `INSERT INTO public.sending_accounts
       (email, sender_name, provider, account_type, smtp_host, smtp_port, smtp_user, smtp_pass_encrypted, imap_host, imap_port, daily_limit, sent_today, warmup_enabled, warmup_started_at, health_score, status, signature)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 0, $12, now(), 100, 'active', $13)
       RETURNING id, email, sender_name, provider, account_type, daily_limit, sent_today, warmup_enabled,
                 warmup_started_at, ${todayLimitSql('sending_accounts')} AS today_limit, health_score, status, signature`,
      [
        String(email).trim(),
        String(sender_name).trim(),
        provider || 'google',
        account_type || 'outreach_satellite',
        smtpHost,
        smtpPort,
        String(smtp_user || '').trim() || String(email).trim(),
        encryptedPass,
        imapHost || null,
        imapPort,
        Math.min(5000, Math.max(1, Number(daily_limit) || 30)),
        warmup_enabled !== false,
        cleanSignature(signature),
      ]
    );

    return NextResponse.json({ success: true, account: rows[0] });
  } catch (err) {
    console.error('Create account error:', err);
    return NextResponse.json(
      { error: 'Lỗi khi thêm hộp thư gửi mới' },
      { status: 500 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Chỉ Quản trị viên (Admin) mới có quyền thay đổi trạng thái hộp thư' },
      { status: 403 }
    );
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }
  try {
    const { id, status, warmup_enabled, restart_warmup, signature } = await req.json();
    if (!isUuid(id)) return NextResponse.json({ error: 'Dữ liệu không hợp lệ' }, { status: 400 });
    await ensureRuntimeSchema();
    const sets: string[] = [];
    const params: unknown[] = [id];
    if (status !== undefined) {
      if (!['active', 'paused'].includes(status)) {
        return NextResponse.json({ error: 'Trạng thái không hợp lệ' }, { status: 400 });
      }
      params.push(status);
      const n = params.length;
      // Bật lại hộp thư đang lỗi thì xóa lỗi cũ để cron thử gửi lại
      sets.push(`status = $${n}::account_status`, `last_error = CASE WHEN $${n}::text = 'active' THEN NULL ELSE last_error END`);
    }
    if (typeof warmup_enabled === 'boolean') {
      params.push(warmup_enabled);
      sets.push(`warmup_enabled = $${params.length}`);
    }
    if (typeof signature === 'string') {
      params.push(cleanSignature(signature));
      sets.push('signature = $' + params.length);
    }
    if (restart_warmup === true) {
      sets.push('warmup_enabled = true', 'warmup_started_at = now()');
    }
    if (sets.length === 0) return NextResponse.json({ error: 'Không có gì để cập nhật' }, { status: 400 });
    const rows = await query(
      `UPDATE public.sending_accounts SET ${sets.join(', ')} WHERE id = $1
       RETURNING id, status, last_error, warmup_enabled, warmup_started_at, signature,
                 ${todayLimitSql('sending_accounts')} AS today_limit`,
      params
    );
    if (rows.length === 0) return NextResponse.json({ error: 'Không tìm thấy hộp thư' }, { status: 404 });
    return NextResponse.json({ success: true, account: rows[0] });
  } catch (err) {
    console.error('PATCH /api/accounts error:', err);
    return NextResponse.json({ error: 'Lỗi cập nhật hộp thư' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user || user.role !== 'admin') {
    return NextResponse.json(
      { error: 'Chỉ Quản trị viên (Admin) mới có quyền xóa hộp thư gửi' },
      { status: 403 }
    );
  }
  const pool = getPool();
  if (!pool) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }

  let id = req.nextUrl.searchParams.get('id') || '';
  if (!id) {
    try {
      const body = await req.json();
      id = String(body?.id || '');
    } catch {
      // không có body
    }
  }
  if (!isUuid(id)) {
    return NextResponse.json({ error: 'Mã hộp thư không hợp lệ' }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'UPDATE public.campaigns SET sending_account_ids = array_remove(sending_account_ids, $1::uuid) WHERE $1::uuid = ANY(sending_account_ids)',
      [id]
    );
    const res = await client.query<{ id: string; email: string }>(
      'DELETE FROM public.sending_accounts WHERE id = $1 RETURNING id, email',
      [id]
    );
    if (res.rows.length === 0) {
      await client.query('ROLLBACK');
      return NextResponse.json({ error: 'Không tìm thấy hộp thư' }, { status: 404 });
    }
    await client.query('COMMIT');
    return NextResponse.json({ success: true, deleted: res.rows[0] });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('DELETE /api/accounts error:', err);
    return NextResponse.json({ error: 'Lỗi xóa hộp thư' }, { status: 500 });
  } finally {
    client.release();
  }
}

import { connection, NextRequest, NextResponse } from 'next/server';
import { isDatabaseConfigured, query } from '@/lib/db';
import { getSessionUser, requireUser } from '@/lib/auth';
import { isUuid } from '@/lib/campaign-leads';
import { buildLead, isKnownRole, isValidEmail, LEAD_FIELDS, LeadInput, parseRole } from '@/lib/lead-import';
import type { Lead, LeadRoleType } from '@/lib/types';

export async function GET(req: NextRequest) {
  const session = await requireUser();
  if (session instanceof NextResponse) return session;
  await connection();
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ leads: [] });
  }
  const sp = req.nextUrl.searchParams;
  if (sp.has('page')) return listPage(sp);
  try {
    const requested = Number(sp.get('limit'));
    const limit = Number.isFinite(requested) && requested > 0 ? Math.min(requested, 20000) : 500;
    const leads = await query(
      'SELECT * FROM public.leads ORDER BY created_at DESC LIMIT $1',
      [limit]
    );
    return NextResponse.json({ leads });
  } catch (err) {
    console.error('GET /api/leads error:', err);
    return NextResponse.json({ error: 'Lỗi tải danh bạ khách hàng' }, { status: 500 });
  }
}

const PAGE_SIZES = [25, 50, 100];
const LEAD_STATUSES = [
  'new',
  'contacted',
  'replied',
  'interested',
  'onboarded_b2b',
  'bounced',
  'unsubscribed',
];

/**
 * Danh bạ theo trang: ?page=1&page_size=50&q=...&role=buyer|supplier&status=...
 * Tìm kiếm và lọc chạy trên toàn bộ danh bạ trong database.
 */
async function listPage(sp: URLSearchParams) {
  const size = Number(sp.get('page_size'));
  const pageSize = PAGE_SIZES.includes(size) ? size : 50;
  const page = Math.max(1, Math.floor(Number(sp.get('page')) || 1));
  const q = (sp.get('q') || '').trim().slice(0, 200);
  const role = sp.get('role');
  const status = sp.get('status');

  const where: string[] = [];
  const params: unknown[] = [];
  const param = (v: unknown) => {
    params.push(v);
    return '$' + params.length;
  };
  if (role === 'buyer' || role === 'supplier') {
    where.push('role_type::text = ' + param(role));
  }
  if (status && LEAD_STATUSES.includes(status)) {
    where.push('status::text = ' + param(status));
  }
  if (q) {
    // thoát ký tự đặc biệt của LIKE để tìm đúng chữ người dùng gõ
    const p = param('%' + q.replace(/[\\%_]/g, (c) => '\\' + c) + '%');
    const cols = [
      'company_name',
      'email',
      'first_name',
      'last_name',
      'hs_code',
      'product_category',
      'customs_note',
    ];
    where.push('(' + cols.map((c) => c + ' ILIKE ' + p).join(' OR ') + ')');
  }
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';

  try {
    const [{ total }] = await query<{ total: number }>(
      'SELECT count(*)::int AS total FROM public.leads ' + whereSql,
      params
    );
    const [{ total_all }] = await query<{ total_all: number }>(
      'SELECT count(*)::int AS total_all FROM public.leads'
    );
    const lastPage = Math.max(1, Math.ceil(total / pageSize));
    const current = Math.min(page, lastPage);
    const limitP = '$' + (params.length + 1);
    const offsetP = '$' + (params.length + 2);
    const leads = await query(
      'SELECT * FROM public.leads ' +
        whereSql +
        ' ORDER BY created_at DESC, id LIMIT ' +
        limitP +
        ' OFFSET ' +
        offsetP,
      [...params, pageSize, (current - 1) * pageSize]
    );
    return NextResponse.json({ leads, total, total_all, page: current, page_size: pageSize });
  } catch (err) {
    console.error('GET /api/leads page error:', err);
    return NextResponse.json({ error: 'Lỗi tải danh bạ khách hàng' }, { status: 500 });
  }
}

const MAX_ROWS_PER_REQUEST = 1000;
const MAX_FIELD_LENGTH = 2000;

/** Chỉ giữ các trường đã biết, ép về chuỗi và cắt độ dài. */
function sanitize(raw: unknown): Partial<Record<keyof LeadInput, string>> {
  const out: Partial<Record<keyof LeadInput, string>> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const { key } of LEAD_FIELDS) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v === 'string' || typeof v === 'number') {
      out[key] = String(v).slice(0, MAX_FIELD_LENGTH);
    }
  }
  return out;
}

type ImportMode = 'skip' | 'update';

/**
 * Thêm khách hàng vào danh bạ.
 * - Thêm một người: body là một object khách hàng. Trả 409 nếu email đã tồn tại.
 * - Import nhiều người: body = { leads: [...], mode: 'skip' | 'update', default_role }.
 *   Mỗi phần tử của leads là dữ liệu thô theo trường (chưa điền mặc định).
 *   mode 'skip' bỏ qua email đã có, 'update' cập nhật các ô có dữ liệu (ô trống giữ nguyên).
 */
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập lại' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Dữ liệu gửi lên không hợp lệ' }, { status: 400 });
  }

  const isBulk = Array.isArray(body.leads);
  const rawList = (isBulk ? body.leads : [body]) as unknown[];
  const mode: ImportMode = body.mode === 'update' ? 'update' : 'skip';
  const defaultRole: LeadRoleType = body.default_role === 'supplier' ? 'supplier' : 'buyer';

  if (rawList.length === 0) {
    return NextResponse.json({ error: 'Không có dòng dữ liệu nào' }, { status: 400 });
  }
  if (rawList.length > MAX_ROWS_PER_REQUEST) {
    return NextResponse.json(
      { error: `Mỗi lần gửi tối đa ${MAX_ROWS_PER_REQUEST} dòng` },
      { status: 400 }
    );
  }

  // Chuẩn hóa, loại email sai và email trùng trong cùng lần gửi.
  // *_given cho biết ô đó có dữ liệu thật trong file, để chế độ cập nhật
  // không ghi đè vai trò / quốc gia / múi giờ cũ bằng giá trị mặc định.
  const seen = new Set<string>();
  const valid: (LeadInput & { role_given: boolean; country_given: boolean; timezone_given: boolean })[] = [];
  let invalid = 0;
  let duplicated = 0;
  for (const raw of rawList) {
    const src = sanitize(raw);
    const lead = buildLead(src, isBulk ? defaultRole : parseRole(src.role_type, 'buyer'));
    if (!isValidEmail(lead.email)) {
      invalid++;
      continue;
    }
    if (seen.has(lead.email)) {
      duplicated++;
      continue;
    }
    seen.add(lead.email);
    valid.push({
      ...lead,
      role_given: isKnownRole(src.role_type),
      country_given: Boolean(String(src.country ?? '').trim()),
      timezone_given: Boolean(String(src.timezone ?? '').trim()),
    });
  }

  if (!isBulk && valid.length === 0) {
    return NextResponse.json({ error: 'Địa chỉ email không hợp lệ' }, { status: 400 });
  }
  if (valid.length === 0) {
    return NextResponse.json({ success: true, inserted: 0, updated: 0, skipped: 0, invalid, duplicated, leads: [] });
  }

  const conflictClause =
    mode === 'update'
      ? `ON CONFLICT (email) DO UPDATE SET
           first_name = COALESCE(NULLIF(EXCLUDED.first_name, ''), leads.first_name),
           last_name = COALESCE(NULLIF(EXCLUDED.last_name, ''), leads.last_name),
           company_name = COALESCE(NULLIF(EXCLUDED.company_name, ''), leads.company_name),
           role_type = CASE WHEN (SELECT role_given FROM x WHERE x.email = EXCLUDED.email)
                            THEN EXCLUDED.role_type ELSE leads.role_type END,
           country = CASE WHEN (SELECT country_given FROM x WHERE x.email = EXCLUDED.email)
                          THEN EXCLUDED.country ELSE leads.country END,
           timezone = CASE WHEN (SELECT timezone_given OR country_given FROM x WHERE x.email = EXCLUDED.email)
                           THEN EXCLUDED.timezone ELSE leads.timezone END,
           hs_code = COALESCE(NULLIF(EXCLUDED.hs_code, ''), leads.hs_code),
           product_category = COALESCE(NULLIF(EXCLUDED.product_category, ''), leads.product_category),
           customs_note = COALESCE(NULLIF(EXCLUDED.customs_note, ''), leads.customs_note),
           updated_at = now()`
      : 'ON CONFLICT (email) DO NOTHING';

  try {
    const rows = await query<Lead & { inserted: boolean }>(
      `WITH x AS (
         SELECT * FROM jsonb_to_recordset($1::jsonb) AS r(
           email text, first_name text, last_name text, company_name text, role_type text,
           country text, timezone text, hs_code text, product_category text, customs_note text,
           role_given boolean, country_given boolean, timezone_given boolean
         )
       )
       INSERT INTO public.leads
         (email, first_name, last_name, company_name, role_type, country, timezone, hs_code, product_category, customs_note)
       SELECT email, first_name, last_name, company_name, role_type::lead_role_type, country, timezone,
              hs_code, product_category, customs_note
       FROM x
       ${conflictClause}
       RETURNING *, (xmax = 0) AS inserted`,
      [JSON.stringify(valid)]
    );

    const inserted = rows.filter((r) => r.inserted).length;
    const updated = rows.length - inserted;
    const skipped = valid.length - rows.length;
    const leads: Lead[] = rows.map((row) => {
      const lead: Partial<Lead & { inserted: boolean }> = { ...row };
      delete lead.inserted;
      return lead as Lead;
    });

    if (!isBulk) {
      if (rows.length === 0) {
        return NextResponse.json(
          { error: 'Email này đã có trong danh bạ' },
          { status: 409 }
        );
      }
      return NextResponse.json({ success: true, lead: leads[0] });
    }

    return NextResponse.json({ success: true, inserted, updated, skipped, invalid, duplicated, leads });
  } catch (err) {
    console.error('POST /api/leads error:', err);
    return NextResponse.json({ error: 'Lỗi lưu khách hàng vào cơ sở dữ liệu' }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: 'Vui lòng đăng nhập lại' }, { status: 401 });
  }
  if (!isDatabaseConfigured()) {
    return NextResponse.json({ error: 'Chưa cấu hình DATABASE_URL' }, { status: 500 });
  }

  let ids: string[] = [];
  const qId = req.nextUrl.searchParams.get('id');
  if (qId) {
    ids = [qId];
  } else {
    try {
      const body = await req.json();
      if (Array.isArray(body?.ids)) {
        ids = body.ids.map((x: unknown) => String(x || ''));
      } else if (body?.id) {
        ids = [String(body.id)];
      }
    } catch {
      // không có body
    }
  }

  const validIds = [...new Set(ids)].filter((id) => isUuid(id));
  if (validIds.length === 0) {
    return NextResponse.json({ error: 'Mã khách hàng không hợp lệ' }, { status: 400 });
  }
  if (validIds.length > MAX_ROWS_PER_REQUEST) {
    return NextResponse.json(
      { error: `Mỗi lần xóa tối đa ${MAX_ROWS_PER_REQUEST} khách hàng` },
      { status: 400 }
    );
  }

  try {
    const deleted = await query<{ id: string; email: string }>(
      'DELETE FROM public.leads WHERE id = ANY($1::uuid[]) RETURNING id, email',
      [validIds]
    );
    if (deleted.length === 0) {
      return NextResponse.json({ error: 'Không tìm thấy khách hàng để xóa' }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      deletedCount: deleted.length,
      deletedIds: deleted.map((d) => d.id),
    });
  } catch (err) {
    console.error('DELETE /api/leads error:', err);
    return NextResponse.json({ error: 'Lỗi xóa khách hàng' }, { status: 500 });
  }
}

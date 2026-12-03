import type { LeadRoleType } from './types';

/** Dữ liệu một khách hàng gửi lên API khi thêm mới hoặc import. */
export interface LeadInput {
  email: string;
  first_name: string;
  last_name: string;
  company_name: string;
  role_type: LeadRoleType;
  country: string;
  timezone: string;
  hs_code: string;
  product_category: string;
  customs_note: string;
}

export const LEAD_FIELDS: { key: keyof LeadInput; label: string }[] = [
  { key: 'email', label: 'Email' },
  { key: 'first_name', label: 'Tên' },
  { key: 'last_name', label: 'Họ' },
  { key: 'company_name', label: 'Công ty' },
  { key: 'role_type', label: 'Vai trò' },
  { key: 'country', label: 'Quốc gia' },
  { key: 'timezone', label: 'Múi giờ' },
  { key: 'hs_code', label: 'Mã HS' },
  { key: 'product_category', label: 'Ngành hàng' },
  { key: 'customs_note', label: 'Ghi chú' },
];

/**
 * Trường dùng khi ghép cột lúc import. Ngoài các trường của LeadInput còn có
 * ba trường phụ, được xử lý ngay trên trình duyệt trước khi gửi lên máy chủ:
 * - email_alt: email dự phòng, dùng khi ô Email trống (ví dụ Email công ty)
 * - full_name: họ tên viết liền, tự tách thành Tên và Họ
 * - job_title: chức vụ, ghi vào Ghi chú
 */
export type ImportField = keyof LeadInput | 'email_alt' | 'full_name' | 'job_title';

export const IMPORT_FIELDS: { key: ImportField; label: string }[] = [
  { key: 'email', label: 'Email' },
  { key: 'email_alt', label: 'Email dự phòng' },
  { key: 'full_name', label: 'Họ và tên' },
  { key: 'first_name', label: 'Tên' },
  { key: 'last_name', label: 'Họ' },
  { key: 'company_name', label: 'Công ty' },
  { key: 'job_title', label: 'Chức vụ' },
  { key: 'role_type', label: 'Vai trò' },
  { key: 'country', label: 'Quốc gia' },
  { key: 'timezone', label: 'Múi giờ' },
  { key: 'hs_code', label: 'Mã HS' },
  { key: 'product_category', label: 'Ngành hàng' },
  { key: 'customs_note', label: 'Ghi chú' },
];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function isValidEmail(email: string): boolean {
  return EMAIL_RE.test(email);
}

/** "Tên Công Ty" -> "ten_cong_ty" */
export function normalizeHeader(header: string): string {
  return header
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

/** Các tên cột được chấp nhận trong file (đã chuẩn hóa) cho từng trường. */
const HEADER_ALIASES: Record<ImportField, string[]> = {
  email: [
    'email',
    'e_mail',
    'mail',
    'dia_chi_email',
    'email_address',
    'email_nguoi_lien_he',
    'email_lien_he',
    'contact_email',
  ],
  email_alt: ['email_cong_ty', 'email_doanh_nghiep', 'email_chung', 'company_email', 'general_email'],
  full_name: [
    'ho_ten',
    'ho_va_ten',
    'ten_nguoi_lien_he',
    'nguoi_lien_he',
    'full_name',
    'fullname',
    'name',
    'contact_name',
    'contact_person',
  ],
  first_name: ['first_name', 'firstname', 'ten', 'ten_khach', 'ten_lien_he', 'given_name'],
  last_name: ['last_name', 'lastname', 'ho', 'surname', 'family_name'],
  company_name: [
    'company_name',
    'company',
    'cong_ty',
    'ten_cong_ty',
    'doanh_nghiep',
    'ten_doanh_nghiep',
    'organization',
  ],
  job_title: ['chuc_vu', 'chuc_danh', 'vi_tri', 'job_title', 'title', 'position'],
  role_type: ['role_type', 'role', 'vai_tro', 'loai', 'doi_tuong', 'type'],
  country: ['country', 'quoc_gia', 'nuoc', 'country_code', 'thi_truong', 'market'],
  timezone: ['timezone', 'time_zone', 'mui_gio', 'tz'],
  hs_code: ['hs_code', 'hs', 'ma_hs', 'hscode'],
  product_category: [
    'product_category',
    'category',
    'nganh_hang',
    'san_pham',
    'product',
    'products',
    'mat_hang',
    'nhom_san_pham',
    'nhom_hang',
  ],
  customs_note: ['customs_note', 'note', 'notes', 'ghi_chu', 'ghi_chu_hai_quan', 'nang_luc'],
};

/** Trả về map: tên cột gốc trong file -> trường tương ứng (nếu nhận ra). */
export function mapHeaders(headers: string[]): Record<string, ImportField | null> {
  const result: Record<string, ImportField | null> = {};
  const used = new Set<ImportField>();
  for (const h of headers) {
    const norm = normalizeHeader(h);
    let found: ImportField | null = null;
    for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [ImportField, string[]][]) {
      if (!used.has(field) && aliases.includes(norm)) {
        found = field;
        break;
      }
    }
    if (found) used.add(found);
    result[h] = found;
  }
  // Cột có chữ "email" nhưng tên lạ: gán vào Email, rồi Email dự phòng nếu còn trống.
  for (const h of headers) {
    if (result[h] || !/e_?mail/.test(normalizeHeader(h))) continue;
    const field = !used.has('email') ? 'email' : !used.has('email_alt') ? 'email_alt' : null;
    if (field) {
      used.add(field);
      result[h] = field;
    }
  }
  // Chỉ có một cột email (ví dụ chỉ có Email công ty): dùng luôn làm Email chính.
  if (!used.has('email')) {
    const alt = headers.find((h) => result[h] === 'email_alt');
    if (alt) result[alt] = 'email';
  }
  return result;
}

/** Vị trí dòng tên cột: dòng đầu tiên (trong 10 dòng đầu) có ô chứa chữ email. */
export function findHeaderRow(rows: string[][]): number {
  const limit = Math.min(rows.length, 10);
  for (let i = 0; i < limit; i++) {
    if (rows[i].some((c) => /e_?mail/.test(normalizeHeader(String(c ?? ''))))) return i;
  }
  return 0;
}

/** Lấy mọi địa chỉ email hợp lệ trong một ô (ô có thể chứa nhiều email). */
export function extractEmails(value: string | undefined): string[] {
  return (value || '')
    .split(/[\s,;]+/)
    .map((v) => v.trim().replace(/^mailto:/i, '').toLowerCase())
    .filter(isValidEmail);
}

const HONORIFIC_RE = /^(mr|mrs|ms|miss|dr|prof|sir|madam)\.?$/i;

const VN_SURNAMES = new Set([
  'nguyen', 'tran', 'le', 'pham', 'hoang', 'huynh', 'phan', 'vu', 'vo', 'dang', 'bui', 'do',
  'ho', 'ngo', 'duong', 'ly', 'trinh', 'dinh', 'mai', 'truong', 'cao', 'lam', 'luong', 'ta',
]);

/**
 * Tách họ tên viết liền.
 * - Tên nước ngoài: "Mr. Daan van de Sande" -> Tên "Daan", Họ "van de Sande".
 * - Tên Việt (bắt đầu bằng họ phổ biến): "Nguyễn Văn An" -> Tên "An", Họ "Nguyễn Văn".
 */
export function splitFullName(name: string | undefined): { first: string; last: string } {
  const parts = (name || '').trim().split(/\s+/).filter(Boolean);
  while (parts.length > 1 && HONORIFIC_RE.test(parts[0])) parts.shift();
  if (parts.length === 0) return { first: '', last: '' };
  if (parts.length > 1 && VN_SURNAMES.has(normalizeHeader(parts[0]))) {
    return { first: parts[parts.length - 1], last: parts.slice(0, -1).join(' ') };
  }
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

/**
 * Gộp các trường phụ của một dòng import về các trường của LeadInput:
 * chọn email chính, tách họ tên, ghi chức vụ và email còn lại vào Ghi chú.
 */
export function resolveImportRow(
  row: Partial<Record<ImportField, string>>
): Partial<Record<keyof LeadInput, string>> {
  const out: Partial<Record<keyof LeadInput, string>> = {};
  for (const { key } of LEAD_FIELDS) {
    if (row[key] != null) out[key] = row[key];
  }

  const primary = extractEmails(row.email);
  const alt = extractEmails(row.email_alt);
  const chosen = primary[0] || alt[0];
  // Không tìm được email hợp lệ thì giữ nguyên ô gốc để báo "Email sai".
  out.email = chosen || (row.email || row.email_alt || '').trim();

  if (!String(out.first_name ?? '').trim() && !String(out.last_name ?? '').trim() && row.full_name) {
    const { first, last } = splitFullName(row.full_name);
    out.first_name = first;
    out.last_name = last;
  }

  const notes: string[] = [];
  if (String(row.customs_note ?? '').trim()) notes.push(String(row.customs_note).trim());
  if (String(row.job_title ?? '').trim()) notes.push(`Chức vụ: ${String(row.job_title).trim()}`);
  const others = [...new Set([...primary, ...alt])].filter((e) => e !== chosen);
  if (others.length) notes.push(`Email khác: ${others.join(', ')}`);
  if (notes.length) out.customs_note = notes.join('; ');
  return out;
}

const SUPPLIER_WORDS = ['supplier', 'nha_cung_cap', 'ncc', 'supplier_vn', 'nha_may', 'seller'];
const BUYER_WORDS = ['buyer', 'nguoi_mua', 'khach_mua', 'buyer_quoc_te', 'importer', 'nha_nhap_khau'];

export function isKnownRole(value: string | undefined): boolean {
  const v = normalizeHeader(value || '');
  return SUPPLIER_WORDS.includes(v) || BUYER_WORDS.includes(v);
}

export function parseRole(value: string | undefined, fallback: LeadRoleType): LeadRoleType {
  const v = normalizeHeader(value || '');
  if (!v) return fallback;
  if (SUPPLIER_WORDS.includes(v)) return 'supplier';
  if (BUYER_WORDS.includes(v)) return 'buyer';
  return fallback;
}

const COUNTRY_TIMEZONES: Record<string, string> = {
  VN: 'Asia/Ho_Chi_Minh',
  US: 'America/New_York',
  CA: 'America/Toronto',
  GB: 'Europe/London',
  UK: 'Europe/London',
  DE: 'Europe/Berlin',
  FR: 'Europe/Paris',
  NL: 'Europe/Amsterdam',
  IT: 'Europe/Rome',
  ES: 'Europe/Madrid',
  AU: 'Australia/Sydney',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  CN: 'Asia/Shanghai',
  SG: 'Asia/Singapore',
  TH: 'Asia/Bangkok',
  AE: 'Asia/Dubai',
  IN: 'Asia/Kolkata',
  SA: 'Asia/Riyadh',
  BE: 'Europe/Brussels',
  CH: 'Europe/Zurich',
  PL: 'Europe/Warsaw',
  RU: 'Europe/Moscow',
  TR: 'Europe/Istanbul',
  IL: 'Asia/Jerusalem',
  EG: 'Africa/Cairo',
  ID: 'Asia/Jakarta',
  MY: 'Asia/Kuala_Lumpur',
  PH: 'Asia/Manila',
  TW: 'Asia/Taipei',
  HK: 'Asia/Hong_Kong',
  NZ: 'Pacific/Auckland',
  MX: 'America/Mexico_City',
  BR: 'America/Sao_Paulo',
  ZA: 'Africa/Johannesburg',
};

const COUNTRY_NAMES: Record<string, string> = {
  viet_nam: 'VN',
  vietnam: 'VN',
  my: 'US',
  usa: 'US',
  united_states: 'US',
  hoa_ky: 'US',
  canada: 'CA',
  anh: 'GB',
  vuong_quoc_anh: 'GB',
  united_kingdom: 'GB',
  great_britain: 'GB',
  england: 'GB',
  ha_lan: 'NL',
  netherlands: 'NL',
  holland: 'NL',
  y: 'IT',
  italy: 'IT',
  tay_ban_nha: 'ES',
  spain: 'ES',
  bi: 'BE',
  belgium: 'BE',
  thuy_si: 'CH',
  switzerland: 'CH',
  ba_lan: 'PL',
  poland: 'PL',
  nga: 'RU',
  russia: 'RU',
  tho_nhi_ky: 'TR',
  turkey: 'TR',
  uae: 'AE',
  a_rap_thong_nhat: 'AE',
  cac_tieu_vuong_quoc_a_rap_thong_nhat: 'AE',
  united_arab_emirates: 'AE',
  dubai: 'AE',
  a_rap_xe_ut: 'SA',
  saudi_arabia: 'SA',
  an_do: 'IN',
  india: 'IN',
  israel: 'IL',
  ai_cap: 'EG',
  egypt: 'EG',
  indonesia: 'ID',
  malaysia: 'MY',
  philippines: 'PH',
  phi_lip_pin: 'PH',
  dai_loan: 'TW',
  taiwan: 'TW',
  hong_kong: 'HK',
  new_zealand: 'NZ',
  mexico: 'MX',
  brazil: 'BR',
  nam_phi: 'ZA',
  south_africa: 'ZA',
  duc: 'DE',
  germany: 'DE',
  phap: 'FR',
  france: 'FR',
  uc: 'AU',
  australia: 'AU',
  nhat_ban: 'JP',
  japan: 'JP',
  han_quoc: 'KR',
  korea: 'KR',
  trung_quoc: 'CN',
  china: 'CN',
  singapore: 'SG',
  thai_lan: 'TH',
  thailand: 'TH',
};

export function normalizeCountry(value: string | undefined, role: LeadRoleType): string {
  // "UAE / Ấn Độ" hoặc "Pháp, Anh": lấy nước đầu tiên
  const raw = (value || '').split(/[\/,;]/)[0].trim();
  if (!raw) return role === 'supplier' ? 'VN' : 'US';
  if (/^[a-z]{2}$/i.test(raw)) return raw.toUpperCase();
  return COUNTRY_NAMES[normalizeHeader(raw)] || raw;
}

export function guessTimezone(country: string, role: LeadRoleType): string {
  return COUNTRY_TIMEZONES[country.toUpperCase()] || (role === 'supplier' ? 'Asia/Ho_Chi_Minh' : 'America/New_York');
}

/** Chuẩn hóa dữ liệu thô (từ form hoặc từ một dòng CSV đã map cột) thành LeadInput. */
export function buildLead(raw: Partial<Record<keyof LeadInput, string>>, defaultRole: LeadRoleType): LeadInput {
  const role = parseRole(raw.role_type, defaultRole);
  const country = normalizeCountry(raw.country, role);
  const clean = (v?: string) => (v || '').trim();
  return {
    email: clean(raw.email).toLowerCase(),
    first_name: clean(raw.first_name),
    last_name: clean(raw.last_name),
    company_name: clean(raw.company_name),
    role_type: role,
    country,
    timezone: clean(raw.timezone) || guessTimezone(country, role),
    hs_code: clean(raw.hs_code),
    product_category: clean(raw.product_category),
    customs_note: clean(raw.customs_note),
  };
}

export const CSV_TEMPLATE =
  'email,ten,ho,cong_ty,vai_tro,quoc_gia,ma_hs,nganh_hang,ghi_chu\n' +
  'purchasing@example.com,Michael,Carter,Pacific Foods Import LLC,buyer,US,0801.32,Hạt điều,Nhập 14 cont/năm\n' +
  'sales@example.vn,Tuấn,Hoàng,Công ty TNHH Gỗ Bình Dương,supplier,VN,9403.60,Nội thất gỗ,Có chứng nhận FSC\n';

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

/** Các tên cột được chấp nhận trong file CSV (đã chuẩn hóa) cho từng trường. */
const HEADER_ALIASES: Record<keyof LeadInput, string[]> = {
  email: ['email', 'e_mail', 'mail', 'dia_chi_email', 'email_address'],
  first_name: ['first_name', 'firstname', 'ten', 'ten_khach', 'ten_lien_he', 'given_name'],
  last_name: ['last_name', 'lastname', 'ho', 'surname', 'family_name'],
  company_name: ['company_name', 'company', 'cong_ty', 'ten_cong_ty', 'doanh_nghiep', 'organization'],
  role_type: ['role_type', 'role', 'vai_tro', 'loai', 'doi_tuong', 'type'],
  country: ['country', 'quoc_gia', 'nuoc', 'country_code'],
  timezone: ['timezone', 'time_zone', 'mui_gio', 'tz'],
  hs_code: ['hs_code', 'hs', 'ma_hs', 'hscode'],
  product_category: ['product_category', 'category', 'nganh_hang', 'san_pham', 'product', 'mat_hang'],
  customs_note: ['customs_note', 'note', 'notes', 'ghi_chu', 'ghi_chu_hai_quan', 'nang_luc'],
};

/** Trả về map: tên cột gốc trong file -> trường tương ứng (nếu nhận ra). */
export function mapHeaders(headers: string[]): Record<string, keyof LeadInput | null> {
  const result: Record<string, keyof LeadInput | null> = {};
  const used = new Set<keyof LeadInput>();
  for (const h of headers) {
    const norm = normalizeHeader(h);
    let found: keyof LeadInput | null = null;
    for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [keyof LeadInput, string[]][]) {
      if (!used.has(field) && aliases.includes(norm)) {
        found = field;
        break;
      }
    }
    if (found) used.add(found);
    result[h] = found;
  }
  return result;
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
  united_kingdom: 'GB',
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
  const raw = (value || '').trim();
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

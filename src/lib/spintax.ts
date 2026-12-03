export interface LeadTemplateData {
  first_name?: string;
  last_name?: string;
  company_name?: string;
  hs_code?: string;
  product_category?: string;
  country?: string;
  customs_note?: string;
  email?: string;
  /** Buyer nhận email tiếng Anh nên chữ điền thay khi thiếu dữ liệu cũng là tiếng Anh */
  role_type?: string;
}

/** Các biến cá nhân hóa và trường dữ liệu tương ứng, dùng để cảnh báo khi khách thiếu dữ liệu. */
export const TEMPLATE_FIELDS: { field: keyof LeadTemplateData; label: string; keys: string[] }[] = [
  { field: 'first_name', label: 'Tên', keys: ['first_name', 'Ten_Khach', 'Tên_Khách'] },
  { field: 'company_name', label: 'Công ty', keys: ['company_name', 'Ten_Cong_Ty', 'Tên_Công_Ty'] },
  { field: 'hs_code', label: 'Mã HS', keys: ['hs_code', 'Ma_HS', 'Mã_HS'] },
  {
    field: 'product_category',
    label: 'Ngành hàng',
    keys: ['product_category', 'Nganh_Hang', 'Ngành_Hàng'],
  },
  { field: 'country', label: 'Quốc gia', keys: ['country'] },
];

/** Các trường dữ liệu mà mẫu email có dùng tới. */
export function usedTemplateFields(...templates: string[]): typeof TEMPLATE_FIELDS {
  const keys = new Set<string>();
  for (const t of templates) {
    for (const m of (t || '').matchAll(/\{\{\s*([^}]+?)\s*\}\}/g)) keys.add(m[1].trim());
  }
  return TEMPLATE_FIELDS.filter((f) => f.keys.some((k) => keys.has(k)));
}

/**
 * Resolves Spintax expressions like `{Chào|Xin chào|Gửi}` (including nested braces)
 * and replaces personalization variables like `{{company_name}}`, `{{Tên_Công_Ty}}`, `{{hs_code}}`, `{{Mã_HS}}`.
 */
export function resolveSpintax(text: string): string {
  if (!text) return '';
  let result = text;
  const spintaxRegex = /\{([^{}]+)\}/g;
  // Loop to support nested spintax
  let safety = 0;
  while (spintaxRegex.test(result) && safety < 20) {
    result = result.replace(spintaxRegex, (_, options: string) => {
      const choices = options.split('|');
      const idx = Math.floor(Math.random() * choices.length);
      return choices[idx] ?? '';
    });
    safety++;
  }
  return result;
}

export function parseTemplate(
  template: string,
  leadData: LeadTemplateData,
  extra: Record<string, string> = {}
): string {
  if (!template) return '';

  // Chữ điền thay khi khách thiếu dữ liệu: tiếng Anh cho Buyer, tiếng Việt cho Supplier
  const en = leadData.role_type !== 'supplier';
  const name = leadData.first_name || (en ? 'there' : 'anh/chị');
  const company = leadData.company_name || (en ? 'your company' : 'Quý công ty');
  const hs = leadData.hs_code || (en ? '' : 'N/A');
  const category = leadData.product_category || (en ? 'your products' : 'sản phẩm');

  const variableMap: Record<string, string> = {
    first_name: name,
    last_name: leadData.last_name || '',
    company_name: company,
    hs_code: hs,
    product_category: category,
    country: leadData.country || '',
    customs_note: leadData.customs_note || '',
    email: leadData.email || '',
    // Vietnamese UI aliases
    Ten_Khach: name,
    'Tên_Khách': name,
    Ten_Cong_Ty: company,
    'Tên_Công_Ty': company,
    Ma_HS: hs,
    'Mã_HS': hs,
    Nganh_Hang: category,
    'Ngành_Hàng': category,
    ...extra,
  };

  let output = template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key: string) => {
    const trimmed = key.trim();
    return variableMap[trimmed] !== undefined ? variableMap[trimmed] : `{{${trimmed}}}`;
  });

  output = resolveSpintax(output);
  return output;
}

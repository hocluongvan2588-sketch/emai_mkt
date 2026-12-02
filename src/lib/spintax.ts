export interface LeadTemplateData {
  first_name?: string;
  last_name?: string;
  company_name?: string;
  hs_code?: string;
  product_category?: string;
  country?: string;
  customs_note?: string;
  email?: string;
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

export function parseTemplate(template: string, leadData: LeadTemplateData): string {
  if (!template) return '';

  const variableMap: Record<string, string> = {
    first_name: leadData.first_name || 'anh/chị',
    last_name: leadData.last_name || '',
    company_name: leadData.company_name || 'Quý công ty',
    hs_code: leadData.hs_code || 'N/A',
    product_category: leadData.product_category || 'sản phẩm xuất khẩu',
    country: leadData.country || '',
    customs_note: leadData.customs_note || '',
    email: leadData.email || '',
    // Vietnamese UI aliases
    Ten_Khach: leadData.first_name || 'anh/chị',
    'Tên_Khách': leadData.first_name || 'anh/chị',
    Ten_Cong_Ty: leadData.company_name || 'Quý công ty',
    'Tên_Công_Ty': leadData.company_name || 'Quý công ty',
    Ma_HS: leadData.hs_code || 'N/A',
    'Mã_HS': leadData.hs_code || 'N/A',
    Nganh_Hang: leadData.product_category || 'sản phẩm',
    'Ngành_Hàng': leadData.product_category || 'sản phẩm',
  };

  let output = template.replace(/\{\{\s*([^}]+?)\s*\}\}/g, (_, key: string) => {
    const trimmed = key.trim();
    return variableMap[trimmed] !== undefined ? variableMap[trimmed] : `{{${trimmed}}}`;
  });

  output = resolveSpintax(output);
  return output;
}

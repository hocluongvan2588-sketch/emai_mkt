import { usedTemplateFields, type LeadTemplateData } from '@/lib/spintax';

const VIETNAMESE_RE =
  /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

const FALLBACK: Record<string, { en: string; vi: string }> = {
  first_name: { en: 'there', vi: 'anh/chị' },
  company_name: { en: 'your company', vi: 'Quý công ty' },
  hs_code: { en: '(để trống)', vi: 'N/A' },
  product_category: { en: 'your products', vi: 'sản phẩm' },
  country: { en: '(để trống)', vi: '(để trống)' },
};

export interface TemplateWarning {
  key: string;
  text: string;
}

/**
 * Kiểm tra dữ liệu của các khách đã chọn so với các biến mẫu email đang dùng:
 * khách thiếu dữ liệu (email sẽ dùng chữ điền thay), và với Buyer, dữ liệu viết tiếng Việt
 * sẽ lẫn vào email tiếng Anh.
 */
export function checkTemplates(opts: {
  templates: string[];
  leads: LeadTemplateData[];
  targetType: 'buyer' | 'supplier';
  /** Kiểu chữ thường: email mở đầu phải tự chèn link sàn */
  needsLink: boolean;
  openingBody: string;
}): TemplateWarning[] {
  const warnings: TemplateWarning[] = [];
  const en = opts.targetType === 'buyer';
  const fields = usedTemplateFields(...opts.templates);
  const total = opts.leads.length;

  for (const f of fields) {
    if (total === 0) break;
    const missing = opts.leads.filter((l) => !String(l[f.field] ?? '').trim()).length;
    if (missing > 0) {
      const fb = FALLBACK[f.field]?.[en ? 'en' : 'vi'] ?? '(để trống)';
      warnings.push({
        key: `missing-${f.field}`,
        text: `${missing}/${total} khách chưa có ${f.label}. Email của họ sẽ dùng chữ "${fb}" thay cho biến này.`,
      });
    }
    if (en) {
      const vi = opts.leads.filter((l) => VIETNAMESE_RE.test(String(l[f.field] ?? ''))).length;
      if (vi > 0) {
        warnings.push({
          key: `vi-${f.field}`,
          text: `${vi}/${total} khách có ${f.label} viết tiếng Việt, email tiếng Anh sẽ lẫn chữ Việt. Sửa lại trong Danh bạ hoặc bỏ biến này khỏi mẫu email.`,
        });
      }
    }
  }

  if (opts.needsLink && !/\{\{\s*link_san\s*\}\}/i.test(opts.openingBody || '')) {
    warnings.push({
      key: 'no-link',
      text: 'Email mở đầu kiểu chữ thường chưa có link sàn. Bấm nút + {{link_san}} để chèn link riêng của từng khách.',
    });
  }
  return warnings;
}

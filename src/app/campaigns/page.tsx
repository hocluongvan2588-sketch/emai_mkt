'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Plus,
  Trash2,
  Play,
  Pause,
  Users,
  Mail,
  Clock,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  ChevronRight,
  ChevronLeft,
  UserPlus,
  AlertTriangle,
  Loader2,
  MousePointerClick,
  Bold,
  Italic,
  List,
  ListOrdered,
} from 'lucide-react';
import { Campaign, Lead, SendingAccount } from '@/lib/types';
import { parseTemplate } from '@/lib/spintax';
import { LeadPicker } from '@/components/campaigns/LeadPicker';
import { AddLeadsToCampaignModal } from '@/components/campaigns/AddLeadsToCampaignModal';
import { ImportLeadsModal } from '@/components/leads/ImportLeadsModal';
import { EmailPreview } from '@/components/campaigns/EmailPreview';
import { DEFAULT_CTA_URL, normalizeCtaUrl } from '@/lib/cta';
import { checkTemplates } from '@/lib/template-check';

interface FollowUp {
  /** Số ngày chờ sau email trước đó */
  delay: number;
  /** Tiêu đề riêng (để trống = gửi nối tiếp "Re: ..." từ email mở đầu) */
  subject: string;
  body: string;
}

const MAX_FOLLOW_UPS = 3;

type Target = 'buyer' | 'supplier';

// Nội dung gợi ý cho từng email tiếp theo: nhắc lại, thêm thông tin, rồi email chào kết thúc
const FOLLOW_UP_DEFAULTS_VI: FollowUp[] = [
  {
    delay: 3,
    subject: '',
    body: '{Chào|Gửi} {{first_name}},\n\nTôi xin phép nhắc lại email trước về nguồn hàng mã HS {{Mã_HS}} cho {{Tên_Công_Ty}}.',
  },
  {
    delay: 4,
    subject: '',
    body: '{Chào|Gửi} {{first_name}},\n\nNếu tiện, tôi gửi anh/chị bảng giá FOB tham khảo và hồ sơ năng lực của 2-3 nhà máy phù hợp với {{product_category}}. Anh/chị chỉ cần trả lời "Có".',
  },
  {
    delay: 7,
    subject: '',
    body: '{Chào|Gửi} {{first_name}},\n\nCó lẽ thời điểm này chưa phù hợp với {{Tên_Công_Ty}}, nên đây là email cuối tôi gửi về chủ đề này. Khi cần nguồn hàng mã HS {{Mã_HS}}, anh/chị chỉ cần trả lời email này.',
  },
];

// Buyer quốc tế nhận email tiếng Anh. Mẫu không dùng Ngành hàng vì dữ liệu ngành hàng
// trong danh bạ thường ghi tiếng Việt.
const FOLLOW_UP_DEFAULTS_EN: FollowUp[] = [
  {
    delay: 3,
    subject: '',
    body: '{Hi|Hello} {{first_name}},\n\nJust bringing this back to the top of your inbox. If Vietnamese suppliers are on your list this season, the verified factory list is here: {{link_san}}',
  },
  {
    delay: 4,
    subject: '',
    body: '{Hi|Hello} {{first_name}},\n\nIf it helps, I can send FOB price ranges and capability profiles for 2-3 factories that match what {{Tên_Công_Ty}} buys. Just reply with the product and volume.',
  },
  {
    delay: 7,
    subject: '',
    body: '{Hi|Hello} {{first_name}},\n\nI will not keep filling your inbox, so this is my last note on this. If you need Vietnamese suppliers later, simply reply to this email.',
  },
];

function stripRe(subject: string): string {
  return subject.replace(/^\s*((re|fw|fwd|aw|tr)\s*:\s*)+/i, '').trim();
}

type FormatKind = 'bold' | 'italic' | 'bullet' | 'numbered';

function applyFormatToTextarea(
  el: HTMLTextAreaElement | null,
  currentValue: string,
  kind: FormatKind,
  onChange: (next: string) => void
) {
  if (!el) {
    if (kind === 'bold') onChange(currentValue + '**chữ đậm**');
    else if (kind === 'italic') onChange(currentValue + '*chữ nghiêng*');
    else if (kind === 'bullet') onChange(currentValue + '\n- Mục 1\n- Mục 2');
    else onChange(currentValue + '\n1. Mục 1\n2. Mục 2');
    return;
  }

  const start = el.selectionStart ?? currentValue.length;
  const end = el.selectionEnd ?? currentValue.length;
  const selected = currentValue.slice(start, end);

  let next = currentValue;
  let caretStart = start;
  let caretEnd = end;

  if (kind === 'bold' || kind === 'italic') {
    const marker = kind === 'bold' ? '**' : '*';
    const placeholder = kind === 'bold' ? 'chữ đậm' : 'chữ nghiêng';
    const inner = selected || placeholder;
    const inserted = `${marker}${inner}${marker}`;
    next = currentValue.slice(0, start) + inserted + currentValue.slice(end);
    caretStart = start + marker.length;
    caretEnd = caretStart + inner.length;
  } else {
    const lineStart = currentValue.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
    const lineEndIdx = currentValue.indexOf('\n', end);
    const lineEnd = lineEndIdx === -1 ? currentValue.length : lineEndIdx;
    const block = currentValue.slice(lineStart, lineEnd);
    const lines = block ? block.split('\n') : ['Mục 1'];
    const formatted = lines
      .map((line, i) => {
        const clean = line.replace(/^\s*(?:[-*]|\d+\.)\s+/, '');
        return kind === 'bullet' ? `- ${clean || `Mục ${i + 1}`}` : `${i + 1}. ${clean || `Mục ${i + 1}`}`;
      })
      .join('\n');
    next = currentValue.slice(0, lineStart) + formatted + currentValue.slice(lineEnd);
    caretStart = lineStart;
    caretEnd = lineStart + formatted.length;
  }

  onChange(next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(caretStart, caretEnd);
  });
}

function insertTokenAtCursor(
  el: HTMLTextAreaElement | null,
  currentValue: string,
  token: string,
  onChange: (next: string) => void
) {
  if (!el) {
    onChange(`${currentValue} ${token}`);
    return;
  }
  const start = el.selectionStart ?? currentValue.length;
  const end = el.selectionEnd ?? currentValue.length;
  const next = currentValue.slice(0, start) + token + currentValue.slice(end);
  const pos = start + token.length;
  onChange(next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(pos, pos);
  });
}

const TEMPLATES: Record<
  Target,
  { subject: string; body: string; ctaText: string; followUps: FollowUp[] }
> = {
  buyer: {
    subject: 'Verified Vietnamese suppliers for {{Tên_Công_Ty}}',
    body: '{Hi|Hello} {{first_name}},\n\nI came across {{Tên_Công_Ty}} while looking at importers sourcing from Southeast Asia. We run Vexim Trade, a B2B platform listing verified Vietnamese factories with FOB price ranges, production capacity and export documents you can review before contacting them.\n\nIf you are reviewing suppliers for the coming season, the list is linked below. No account is needed to browse.',
    ctaText: 'View suppliers on Vexim Trade',
    followUps: FOLLOW_UP_DEFAULTS_EN,
  },
  supplier: {
    subject: 'Đưa {{Ngành_Hàng}} của {{Tên_Công_Ty}} tới buyer quốc tế',
    body: '{Chào|Xin chào} {{first_name}},\n\nVexim Trade là sàn B2B kết nối nhà máy Việt Nam với buyer nhập khẩu ở Mỹ, châu Âu và Trung Đông. Buyer trên sàn đang tìm nguồn hàng {{Ngành_Hàng}}, mã HS {{Mã_HS}}.\n\nĐăng gian hàng miễn phí, buyer xem được năng lực và giá FOB của {{Tên_Công_Ty}} rồi liên hệ trực tiếp.',
    ctaText: 'Xem Vexim Trade',
    followUps: FOLLOW_UP_DEFAULTS_VI,
  },
};

const sameFollowUps = (a: FollowUp[], b: FollowUp[]) =>
  a.every((f) => b.some((d) => d.body === f.body));

const STEPS = [
  { num: 1, title: 'Chọn tệp khách hàng', icon: Users },
  { num: 2, title: 'Soạn chuỗi Email', icon: Mail },
  { num: 3, title: 'Hộp thư & Lịch gửi', icon: Clock },
  { num: 4, title: 'Kiểm tra & Khởi chạy', icon: CheckCircle2 },
];

export default function CampaignsPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [accounts, setAccounts] = useState<SendingAccount[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [showWizard, setShowWizard] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);

  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);

  const loadCampaigns = useCallback(
    () =>
      fetch('/api/campaigns')
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.campaigns)) setCampaigns(d.campaigns);
        })
        .catch(console.error),
    []
  );

  const loadLeads = useCallback(
    () =>
      fetch('/api/leads?limit=20000')
        .then((r) => r.json())
        .then((d) => {
          const list: Lead[] = Array.isArray(d.leads) ? d.leads : [];
          setLeads(list);
          return list;
        })
        .catch((err) => {
          console.error(err);
          return [] as Lead[];
        }),
    []
  );

  useEffect(() => {
    loadCampaigns();
    loadLeads();
    fetch('/api/accounts')
      .then((r) => r.json())
      .then((d) => {
        if (!Array.isArray(d.accounts)) return;
        const list: SendingAccount[] = d.accounts;
        setAccounts(list);
        // Mặc định chọn tất cả hộp thư vệ tinh đang hoạt động
        setSelectedAccounts(
          list
            .filter((a) => a.account_type === 'outreach_satellite' && a.status === 'active')
            .map((a) => a.id)
        );
      })
      .catch(console.error);
  }, [loadCampaigns, loadLeads]);

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  // Import CSV mở từ trình tạo (wizard) hoặc từ hộp thoại thêm khách vào chiến dịch có sẵn
  const [importOpen, setImportOpen] = useState(false);
  const [addToCampaign, setAddToCampaign] = useState<Campaign | null>(null);
  const [addSelected, setAddSelected] = useState<Set<string>>(new Set());

  const handleImported = async (emails: string[]) => {
    const list = await loadLeads();
    const emailSet = new Set(emails);
    const role = addToCampaign ? addToCampaign.target_type : targetType;
    const ids = list
      .filter((l) => emailSet.has(l.email.toLowerCase()))
      .filter((l) => role === 'mixed' || l.role_type === role)
      .filter((l) => l.status !== 'bounced' && l.status !== 'unsubscribed')
      .map((l) => l.id);
    if (addToCampaign) {
      setAddSelected((prev) => new Set([...prev, ...ids]));
    } else {
      setSelectedLeadIds((prev) => new Set([...prev, ...ids]));
    }
  };

  // Wizard State
  const [name, setName] = useState('');
  const [targetType, setTargetType] = useState<Target>('buyer');
  const [selectedLeadIds, setSelectedLeadIds] = useState<Set<string>>(new Set());
  const [launching, setLaunching] = useState(false);
  const [launchError, setLaunchError] = useState<string | null>(null);

  const [subject1, setSubject1] = useState(TEMPLATES.buyer.subject);
  const [body1, setBody1] = useState(TEMPLATES.buyer.body);
  const [followUps, setFollowUps] = useState<FollowUp[]>(() =>
    TEMPLATES.buyer.followUps.slice(0, 2).map((f) => ({ ...f }))
  );
  const body1Ref = useRef<HTMLTextAreaElement | null>(null);
  const followUpRefs = useRef<(HTMLTextAreaElement | null)[]>([]);
  const [previewStepIdx, setPreviewStepIdx] = useState(0);
  // Định dạng email kiểu "chữ + nút bấm" dẫn tới trang sàn, hoặc chữ thường (áp dụng cho cả chuỗi)
  const [emailFormat, setEmailFormat] = useState<'button' | 'plain'>('button');
  const [ctaText, setCtaText] = useState(TEMPLATES.buyer.ctaText);
  const [ctaUrl, setCtaUrl] = useState(DEFAULT_CTA_URL);
  const ctaUrlValid = Boolean(normalizeCtaUrl(ctaUrl));

  const changeTarget = (next: Target) => {
    if (next === targetType) return;
    const prev = TEMPLATES[targetType];
    const to = TEMPLATES[next];
    // Mẫu chưa sửa thì đổi sang mẫu của đối tượng mới (tiếng Anh cho Buyer, tiếng Việt cho Supplier)
    if (subject1 === prev.subject) setSubject1(to.subject);
    if (body1 === prev.body) setBody1(to.body);
    if (ctaText === prev.ctaText) setCtaText(to.ctaText);
    if (sameFollowUps(followUps, prev.followUps)) {
      setFollowUps(
        followUps.map((f) => ({ ...(to.followUps[prev.followUps.findIndex((d) => d.body === f.body)] || f) }))
      );
    }
    setTargetType(next);
    setSelectedLeadIds(new Set()); // khách đã chọn thuộc đối tượng cũ
  };
  const updateFollowUp = (idx: number, patch: Partial<FollowUp>) =>
    setFollowUps((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  const addFollowUp = () =>
    setFollowUps((prev) =>
      prev.length >= MAX_FOLLOW_UPS
        ? prev
        : [
            ...prev,
            {
              ...(TEMPLATES[targetType].followUps.find((d) => !prev.some((f) => f.body === d.body)) ||
                TEMPLATES[targetType].followUps[2]),
            },
          ]
    );
  const removeFollowUp = (idx: number) =>
    setFollowUps((prev) => prev.filter((_, i) => i !== idx));
  const activeFollowUps = followUps.filter((f) => f.body.trim());
  // Ngày gửi của từng email tính từ ngày gửi email mở đầu (ngày 1)
  const sendDays = activeFollowUps.reduce<number[]>(
    (days, f) => [...days, days[days.length - 1] + Math.max(1, f.delay || 1)],
    [1]
  );
  const [spintaxPreview, setSpintaxPreview] = useState<{ subject: string; body: string } | null>(
    null
  );
  const [startHour, setStartHour] = useState(8);
  const [endHour, setEndHour] = useState(17);
  const [minDelaySec, setMinDelaySec] = useState(240);
  const [maxDelaySec, setMaxDelaySec] = useState(600);

  const satelliteAccounts = accounts.filter(
    (a) => a.account_type === 'outreach_satellite'
  );

  // React Compiler tự ghi nhớ các giá trị tính toán dưới đây
  const selectedLeads = leads.filter((l) => selectedLeadIds.has(l.id));
  const previewLead = selectedLeads[0] ||
    leads.find((l) => l.role_type === targetType) || {
      first_name: targetType === 'buyer' ? 'Michael' : 'An',
      company_name: targetType === 'buyer' ? 'Pacific Foods Import LLC' : 'Công ty TNHH Mẫu',
      role_type: targetType,
    };
  const previewAccount =
    satelliteAccounts.find((a) => selectedAccounts.includes(a.id)) ||
    satelliteAccounts.find((a) => a.signature) ||
    satelliteAccounts[0];
  const templateWarnings = checkTemplates({
    templates: [subject1, body1, ...followUps.flatMap((f) => [f.subject, f.body])],
    leads: selectedLeads,
    targetType,
    needsLink: emailFormat === 'plain',
    openingBody: body1,
  });

  const handlePreviewSpintax = () => {
    const sampleLead = leads.find((l) => l.role_type === targetType) || leads[0] || {
      first_name: 'Anh/Chị',
      company_name: 'Công ty Mẫu',
      hs_code: '0801.32',
      product_category: 'Nông sản',
    };
    setSpintaxPreview({
      subject: parseTemplate(subject1, sampleLead),
      body: parseTemplate(body1, sampleLead),
    });
  };

  const insertVariable = (token: string) => {
    insertTokenAtCursor(body1Ref.current, body1, token, setBody1);
  };

  const safePreviewIdx = previewStepIdx <= activeFollowUps.length ? previewStepIdx : 0;
  const previewStep =
    safePreviewIdx === 0
      ? { subject: subject1, body: body1 }
      : {
          subject: activeFollowUps[safePreviewIdx - 1].subject.trim()
            ? activeFollowUps[safePreviewIdx - 1].subject
            : `Re: ${stripRe(subject1)}`,
          body: activeFollowUps[safePreviewIdx - 1].body,
        };

  const toggleAccount = (id: string) => {
    setSelectedAccounts((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleLaunchCampaign = async () => {
    setLaunchError(null);
    setLaunching(true);
    try {
    const res = await fetch('/api/campaigns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name,
        target_type: targetType,
        email_format: emailFormat,
        cta_text: ctaText,
        cta_url: ctaUrl,
        sending_account_ids: selectedAccounts,
        start_hour: startHour,
        end_hour: endHour,
        target_timezone: targetType === 'buyer' ? 'America/New_York' : 'Asia/Ho_Chi_Minh',
        min_delay_seconds: minDelaySec,
        max_delay_seconds: maxDelaySec,
        lead_ids: Array.from(selectedLeadIds),
        steps: [
          { step_order: 1, delay_days: 0, subject_template: subject1, body_template: body1 },
          ...activeFollowUps.map((f, i) => ({
            step_order: i + 2,
            delay_days: Math.max(1, f.delay || 1),
            subject_template: f.subject.trim(),
            body_template: f.body,
          })),
        ],
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.campaign) {
      setLaunchError(data.error || 'Không tạo được chiến dịch');
      return;
    }
    setCampaigns((prev) => [data.campaign, ...prev]);
    setShowWizard(false);
    setWizardStep(1);
    setName('');
    setSelectedLeadIds(new Set());
    showToast(
      `Đã bật chiến dịch với ${data.leadsAdded} khách hàng` +
        (data.leadsExcluded ? ` (bỏ qua ${data.leadsExcluded} khách lỗi mail hoặc hủy nhận)` : '')
    );
    } catch {
      setLaunchError('Không kết nối được tới máy chủ');
    } finally {
      setLaunching(false);
    }
  };

  const toggleCampaignStatus = async (id: string) => {
    const target = campaigns.find((c) => c.id === id);
    if (!target) return;
    const nextStatus = target.status === 'active' ? 'paused' : 'active';
    setCampaigns((prev) =>
      prev.map((c) => (c.id === id ? { ...c, status: nextStatus } : c))
    );
    await fetch('/api/campaigns', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, status: nextStatus }),
    });
  };

  const estimatedDailyCapacity = selectedAccounts.reduce((sum, id) => {
    const acc = satelliteAccounts.find((a) => a.id === id);
    return sum + (acc?.daily_limit || 0);
  }, 0);
  const estimatedDays =
    estimatedDailyCapacity > 0 ? Math.ceil(selectedLeadIds.size / estimatedDailyCapacity) : 0;

  const missing: string[] = [];
  if (!name.trim()) missing.push('Đặt tên chiến dịch (bước 1)');
  if (selectedLeadIds.size === 0) missing.push('Chọn ít nhất một khách hàng (bước 1)');
  if (!subject1.trim() || !body1.trim()) missing.push('Nhập tiêu đề và nội dung email mở đầu (bước 2)');
  if (emailFormat === 'button' && !ctaUrlValid) missing.push('Nhập đúng địa chỉ trang sàn cho nút bấm (bước 2)');
  if (selectedAccounts.length === 0) missing.push('Chọn ít nhất một hộp thư gửi (bước 3)');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Quản lý Chiến dịch (Campaign Builder)
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Thiết lập chuỗi email follow-up tự động, xoay vòng hộp thư vệ tinh và tự dừng khi khách trả lời.
          </p>
        </div>
        <button
          onClick={() => setShowWizard(!showWizard)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          {showWizard ? 'Đóng trình tạo' : 'Tạo chiến dịch mới'}
        </button>
      </div>

      {/* 4-Step Campaign Wizard */}
      {showWizard && (
        <div className="rounded-2xl border border-blue-200 bg-white p-6 shadow-sm">
          {/* Stepper */}
          <div className="mb-6 grid grid-cols-2 gap-3 border-b border-slate-100 pb-5 sm:grid-cols-4">
            {STEPS.map((s) => {
              const Icon = s.icon;
              const active = wizardStep === s.num;
              const done = wizardStep > s.num;
              return (
                <button
                  key={s.num}
                  onClick={() => setWizardStep(s.num)}
                  className={`flex items-center gap-2.5 rounded-xl p-2.5 text-left transition-colors ${
                    active
                      ? 'bg-blue-50 text-blue-700'
                      : done
                        ? 'text-emerald-700'
                        : 'text-slate-400'
                  }`}
                >
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                      active
                        ? 'bg-blue-600 text-white'
                        : done
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {s.num}
                  </div>
                  <div className="text-xs font-semibold">{s.title}</div>
                </button>
              );
            })}
          </div>

          {/* Step 1 */}
          {wizardStep === 1 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Tên chiến dịch
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="vd: Tiếp cận Buyer Mỹ ngành hạt điều Q1/2027"
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Đối tượng mục tiêu
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() => changeTarget('buyer')}
                      className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium ${
                        targetType === 'buyer'
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Buyer Quốc tế (Mỹ/EU)
                    </button>
                    <button
                      type="button"
                      onClick={() => changeTarget('supplier')}
                      className={`flex-1 rounded-xl border px-3 py-2.5 text-sm font-medium ${
                        targetType === 'supplier'
                          ? 'border-orange-500 bg-orange-50 text-orange-700'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      Supplier Việt Nam
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Chọn khách hàng nhận email
                </label>
                <p className="mt-0.5 mb-2 text-xs text-slate-500">
                  Lấy từ Danh bạ theo đối tượng đã chọn. Có danh sách mới thì bấm Import CSV, khách trong file sẽ được
                  thêm vào Danh bạ và tự động chọn.
                </p>
                <LeadPicker
                  leads={leads}
                  role={targetType}
                  selected={selectedLeadIds}
                  onChange={setSelectedLeadIds}
                  onImportClick={() => setImportOpen(true)}
                />
              </div>
            </div>
          )}

          {/* Step 2 */}
          {wizardStep === 2 && (
            <div className="space-y-5">
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="text-xs font-bold text-slate-700 uppercase">
                  Định dạng email (áp dụng cho cả chuỗi)
                </div>
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {(
                    [
                      [
                        'button',
                        'Chữ + nút bấm HTML gọn (khuyên dùng)',
                        'Áp dụng cho cả thư 1 và các thư sau. Hỗ trợ in đậm, nghiêng, gạch đầu dòng và 1 nút bấm dẫn tới trang sàn. Không nhồi ảnh để vào Inbox chính.',
                      ],
                      [
                        'plain',
                        'Chữ thường (Plain text)',
                        'Giống thư viết tay thuần túy. Chèn link sàn vào nội dung bằng nút + {{link_san}}.',
                      ],
                    ] as const
                  ).map(([val, label, desc]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setEmailFormat(val)}
                      className={`rounded-xl border p-3 text-left ${
                        emailFormat === val
                          ? 'border-blue-600 bg-blue-50/60 ring-1 ring-blue-600'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-sm font-semibold text-slate-900">{label}</div>
                      <div className="mt-0.5 text-xs text-slate-500">{desc}</div>
                    </button>
                  ))}
                </div>
                {emailFormat === 'button' && (
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-xs font-semibold text-slate-700">
                      Chữ trên nút
                      <input
                        value={ctaText}
                        onChange={(e) => setCtaText(e.target.value)}
                        maxLength={80}
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                    <label className="block text-xs font-semibold text-slate-700">
                      Trang sàn khi bấm nút
                      <input
                        value={ctaUrl}
                        onChange={(e) => setCtaUrl(e.target.value)}
                        placeholder="https://veximtrade.com"
                        className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm font-normal focus:outline-none ${
                          ctaUrlValid
                            ? 'border-slate-200 focus:border-blue-500'
                            : 'border-rose-300 focus:border-rose-500'
                        }`}
                      />
                    </label>
                    <p className="text-[11px] text-slate-500 sm:col-span-2">
                      Mỗi khách nhận một link riêng. Khi khách bấm, hệ thống ghi nhận rồi chuyển sang trang sàn
                      và tự dừng các thư tiếp theo của chuỗi.
                    </p>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-blue-700 uppercase">
                    Ngày 1: Email mở đầu
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {['{{first_name}}', '{{Tên_Công_Ty}}', '{{Ngành_Hàng}}', '{{Mã_HS}}', '{{link_san}}'].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => insertVariable(v)}
                        className="rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                      >
                        + {v}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  value={subject1}
                  onChange={(e) => setSubject1(e.target.value)}
                  placeholder="Tiêu đề email (hỗ trợ Spintax {A|B})..."
                  className="mb-2.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium focus:border-blue-500 focus:outline-none"
                />
                <div className="mb-2 flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                  <button
                    type="button"
                    onClick={() => applyFormatToTextarea(body1Ref.current, body1, 'bold', setBody1)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-white"
                    title="In đậm (**chữ**)"
                  >
                    <Bold className="h-3.5 w-3.5" /> Đậm
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormatToTextarea(body1Ref.current, body1, 'italic', setBody1)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
                    title="In nghiêng (*chữ*)"
                  >
                    <Italic className="h-3.5 w-3.5" /> Nghiêng
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormatToTextarea(body1Ref.current, body1, 'bullet', setBody1)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
                    title="Danh sách gạch đầu dòng (- mục)"
                  >
                    <List className="h-3.5 w-3.5" /> Gạch đầu dòng
                  </button>
                  <button
                    type="button"
                    onClick={() => applyFormatToTextarea(body1Ref.current, body1, 'numbered', setBody1)}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
                    title="Danh sách đánh số (1. mục)"
                  >
                    <ListOrdered className="h-3.5 w-3.5" /> Đánh số
                  </button>
                </div>
                <textarea
                  ref={body1Ref}
                  rows={9}
                  value={body1}
                  onChange={(e) => setBody1(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-blue-500 focus:outline-none"
                />
                <div className="mt-2.5 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handlePreviewSpintax}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Xem trước ngẫu nhiên (Preview Spintax)
                  </button>
                </div>

                {spintaxPreview && (
                  <div className="mt-3 rounded-xl border border-violet-200 bg-violet-50/50 p-3.5 text-xs">
                    <div className="font-semibold text-violet-900">
                      Tiêu đề: {spintaxPreview.subject}
                    </div>
                    <div className="mt-1.5 whitespace-pre-line text-slate-700">
                      {spintaxPreview.body}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700">
                    Xem trước{previewLead.email ? ` gửi ${previewLead.email}` : ''}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {Array.from({ length: activeFollowUps.length + 1 }, (_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setPreviewStepIdx(idx)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          safePreviewIdx === idx
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Thư {idx + 1}
                      </button>
                    ))}
                  </div>
                </div>
                <EmailPreview
                  subject={previewStep.subject}
                  body={previewStep.body}
                  withButton={emailFormat === 'button'}
                  ctaText={ctaText}
                  signature={previewAccount?.signature || ''}
                  lead={previewLead}
                  senderName={previewAccount?.sender_name || 'Người gửi'}
                  senderEmail={previewAccount?.email || ''}
                />
                <p className="mt-1.5 text-[11px] text-slate-500">
                  {previewAccount?.signature
                    ? `Chữ ký lấy từ hộp thư ${previewAccount.email}.`
                    : 'Chưa có chữ ký. Thêm chữ ký cho hộp thư gửi ở trang Hộp thư gửi.'}{' '}
                  Từ ngữ xoay vòng {'{A|B}'} đổi ngẫu nhiên mỗi lần nội dung thay đổi.
                </p>
              </div>
              </div>

              {templateWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Kiểm tra dữ liệu của {selectedLeads.length} khách đã chọn
                  </div>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {templateWarnings.map((w) => (
                      <li key={w.key}>{w.text}</li>
                    ))}
                  </ul>
                </div>
              )}

              {followUps.map((f, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 p-4">
                  <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="text-xs font-bold text-slate-700 uppercase">
                      Email thứ {idx + 2}
                    </span>
                    <span className="text-xs text-slate-500">Chờ</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={f.delay}
                      onChange={(e) => updateFollowUp(idx, { delay: Number(e.target.value) })}
                      className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center text-xs font-semibold"
                      aria-label={`Số ngày chờ trước email thứ ${idx + 2}`}
                    />
                    <span className="text-xs text-slate-500">
                      ngày sau {idx === 0 ? 'email đầu' : `email thứ ${idx + 1}`}
                    </span>
                    {f.body.trim() && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                        Gửi ngày {sendDays[activeFollowUps.indexOf(f) + 1]}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeFollowUp(idx)}
                      className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Bỏ email này
                    </button>
                  </div>

                  <div className="mb-2.5">
                    <input
                      value={f.subject}
                      onChange={(e) => updateFollowUp(idx, { subject: e.target.value })}
                      placeholder="Tiêu đề riêng (để trống = gửi nối tiếp Re: từ email đầu)..."
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium focus:border-blue-500 focus:outline-none"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      {f.subject.trim()
                        ? 'Có tiêu đề riêng: hệ thống gửi thành email tách biệt theo lộ trình (cùng hộp thư gửi). Khách trả lời sẽ tự dừng chuỗi.'
                        : 'Để trống: gửi nối tiếp "Re: (tiêu đề email đầu)" trong cùng hội thoại. Khách trả lời sẽ tự dừng chuỗi.'}
                    </p>
                  </div>

                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1">
                    <div className="flex flex-wrap items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          applyFormatToTextarea(followUpRefs.current[idx] || null, f.body, 'bold', (next) =>
                            updateFollowUp(idx, { body: next })
                          )
                        }
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-white"
                      >
                        <Bold className="h-3.5 w-3.5" /> Đậm
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          applyFormatToTextarea(followUpRefs.current[idx] || null, f.body, 'italic', (next) =>
                            updateFollowUp(idx, { body: next })
                          )
                        }
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
                      >
                        <Italic className="h-3.5 w-3.5" /> Nghiêng
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          applyFormatToTextarea(followUpRefs.current[idx] || null, f.body, 'bullet', (next) =>
                            updateFollowUp(idx, { body: next })
                          )
                        }
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
                      >
                        <List className="h-3.5 w-3.5" /> Gạch đầu dòng
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          applyFormatToTextarea(followUpRefs.current[idx] || null, f.body, 'numbered', (next) =>
                            updateFollowUp(idx, { body: next })
                          )
                        }
                        className="inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-slate-700 hover:bg-white"
                      >
                        <ListOrdered className="h-3.5 w-3.5" /> Đánh số
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {['{{first_name}}', '{{Tên_Công_Ty}}', '{{link_san}}'].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() =>
                            insertTokenAtCursor(followUpRefs.current[idx] || null, f.body, v, (next) =>
                              updateFollowUp(idx, { body: next })
                            )
                          }
                          className="rounded bg-white px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
                        >
                          + {v}
                        </button>
                      ))}
                    </div>
                  </div>

                  <textarea
                    ref={(el) => {
                      followUpRefs.current[idx] = el;
                    }}
                    rows={5}
                    value={f.body}
                    onChange={(e) => updateFollowUp(idx, { body: e.target.value })}
                    placeholder="Để trống thì email này không được gửi"
                    className="w-full rounded-xl border border-slate-200 p-3 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              ))}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={addFollowUp}
                  disabled={followUps.length >= MAX_FOLLOW_UPS}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm email trong chuỗi
                </button>
                <span className="text-xs text-slate-500">
                  Chuỗi {sendDays.length} email, gửi vào ngày {sendDays.join(', ')}. Nên dùng 3 email,
                  tối đa {MAX_FOLLOW_UPS + 1}.
                </span>
              </div>
            </div>
          )}

          {/* Step 3 */}
          {wizardStep === 3 && (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Chọn các hộp thư vệ tinh tham gia xoay vòng
                </label>
                {satelliteAccounts.length === 0 && (
                  <div className="mt-2 rounded-xl border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500">
                    Chưa có hộp thư vệ tinh nào. Admin cần thêm hộp thư ở mục Hộp thư gửi trước.
                  </div>
                )}
                <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {satelliteAccounts.map((acc) => {
                    const checked = selectedAccounts.includes(acc.id);
                    return (
                      <label
                        key={acc.id}
                        className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 ${
                          checked ? 'border-blue-600 bg-blue-50/60' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAccount(acc.id)}
                            className="h-4 w-4 rounded text-blue-600"
                          />
                          <div>
                            <div className="text-sm font-medium text-slate-900">{acc.email}</div>
                            <div className="text-xs text-slate-500">
                              Giới hạn: {acc.daily_limit} mail/ngày · Health {acc.health_score}%
                              {acc.status !== 'active' && (
                                <span className="ml-1 font-semibold text-amber-600">
                                  · {acc.status === 'error' ? 'Đang lỗi' : 'Đang tắt'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-semibold text-slate-700">
                    Khung giờ gửi (theo múi giờ khách hàng)
                  </div>
                  <div className="mt-2 flex items-center gap-3 text-sm">
                    <span>Từ</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={startHour}
                      onChange={(e) => setStartHour(Number(e.target.value))}
                      className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center font-semibold"
                    />
                    <span>giờ đến</span>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={endHour}
                      onChange={(e) => setEndHour(Number(e.target.value))}
                      className="w-16 rounded-lg border border-slate-200 px-2 py-1 text-center font-semibold"
                    />
                    <span>giờ</span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="text-xs font-semibold text-slate-700">
                    Khoảng nghỉ ngẫu nhiên giữa các email (giây)
                  </div>
                  <div className="mt-2 flex items-center gap-3 text-sm">
                    <input
                      type="number"
                      value={minDelaySec}
                      onChange={(e) => setMinDelaySec(Number(e.target.value))}
                      className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-center font-semibold"
                    />
                    <span>—</span>
                    <input
                      type="number"
                      value={maxDelaySec}
                      onChange={(e) => setMaxDelaySec(Number(e.target.value))}
                      className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-center font-semibold"
                    />
                    <span>giây</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Step 4 */}
          {wizardStep === 4 && (
            <div className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50/40 p-5">
              <div className="flex items-center gap-2 text-base font-bold text-emerald-900">
                <ClipboardCheck className="h-5 w-5 text-emerald-600" />
                Tóm tắt cấu hình an toàn trước khi chạy
              </div>
              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
                <div className="rounded-xl bg-white p-3.5 shadow-xs">
                  <div className="text-xs text-slate-500">Khách hàng nhận email</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {selectedLeadIds.size.toLocaleString('vi-VN')} khách
                  </div>
                </div>
                <div className="rounded-xl bg-white p-3.5 shadow-xs">
                  <div className="text-xs text-slate-500">Số email trong chuỗi</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {sendDays.length} email / khách
                  </div>
                </div>
                <div className="rounded-xl bg-white p-3.5 shadow-xs">
                  <div className="text-xs text-slate-500">Thời gian gửi hết email mở đầu</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {estimatedDays > 0 ? `Khoảng ${estimatedDays} ngày làm việc` : '—'}
                  </div>
                </div>
                <div className="rounded-xl bg-white p-3.5 shadow-xs">
                  <div className="text-xs text-slate-500">Hộp thư xoay vòng</div>
                  <div className="mt-1 text-lg font-bold text-slate-900">
                    {selectedAccounts.length} hộp thư
                  </div>
                </div>
                <div className="rounded-xl bg-white p-3.5 shadow-xs">
                  <div className="text-xs text-slate-500">Công suất an toàn tối đa</div>
                  <div className="mt-1 text-lg font-bold text-emerald-600">
                    {estimatedDailyCapacity} email / ngày
                  </div>
                </div>
                <div className="rounded-xl bg-white p-3.5 shadow-xs">
                  <div className="text-xs text-slate-500">Email mở đầu</div>
                  <div className="mt-1 text-lg font-bold text-blue-600">
                    {emailFormat === 'button' ? 'Chữ + nút bấm' : 'Chữ thường'}
                  </div>
                </div>
              </div>

              {missing.length > 0 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
                  <div className="mb-1 flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Cần hoàn thành trước khi bật chiến dịch:
                  </div>
                  <ul className="list-disc space-y-0.5 pl-5">
                    {missing.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}
              {launchError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {launchError}
                </div>
              )}
            </div>
          )}

          {/* Wizard Footer */}
          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={wizardStep === 1}
              onClick={() => setWizardStep((s) => s - 1)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" />
              Quay lại
            </button>

            {wizardStep < 4 ? (
              <button
                type="button"
                onClick={() => setWizardStep((s) => s + 1)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Tiếp theo
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={handleLaunchCampaign}
                disabled={launching || missing.length > 0}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                Bật Chiến Dịch Ngay
              </button>
            )}
          </div>
        </div>
      )}

      {/* Campaigns List */}
      <div className="grid grid-cols-1 gap-4">
        {campaigns.map((camp) => {
          const isActive = camp.status === 'active';
          const replyRate =
            camp.sent_count && camp.sent_count > 0
              ? (((camp.replied_count || 0) / camp.sent_count) * 100).toFixed(1)
              : '0.0';

          return (
            <div
              key={camp.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                      isActive
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-amber-100 text-amber-700'
                    }`}
                  >
                    {isActive ? 'Đang chạy' : 'Tạm dừng'}
                  </span>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                    {camp.target_type === 'buyer' ? 'Buyer Quốc tế' : 'Supplier VN'}
                  </span>
                </div>
                <h3 className="text-base font-bold text-slate-900">{camp.name}</h3>
                {(camp.leads_count || 0) === 0 && (
                  <p className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Chưa có khách hàng nào, chiến dịch sẽ không gửi email. Bấm Thêm khách.
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  Khung giờ: {camp.start_hour}:00 – {camp.end_hour}:00 ({camp.target_timezone}) ·{' '}
                  {camp.sending_account_ids.length} hộp thư xoay vòng
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-6">
                <div className="text-center">
                  <div className="text-xs text-slate-500">Đã gửi</div>
                  <div className="text-base font-bold text-slate-900">
                    {camp.sent_count || 0} / {camp.leads_count || 0}
                  </div>
                </div>
                {!camp.plain_text_only && (
                  <div className="text-center">
                    <div className="inline-flex items-center gap-1 text-xs text-slate-500">
                      <MousePointerClick className="h-3 w-3" /> Bấm link
                    </div>
                    <div className="text-base font-bold text-blue-600">
                      {camp.clicked_count || 0} (
                      {camp.sent_count
                        ? (((camp.clicked_count || 0) / camp.sent_count) * 100).toFixed(1)
                        : '0.0'}
                      %)
                    </div>
                  </div>
                )}
                <div className="text-center">
                  <div className="text-xs text-slate-500">Phản hồi</div>
                  <div className="text-base font-bold text-emerald-600">
                    {camp.replied_count || 0} ({replyRate}%)
                  </div>
                </div>
                <button
                  onClick={() => {
                    setAddSelected(new Set());
                    setAddToCampaign(camp);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Thêm khách
                </button>
                <button
                  onClick={() => toggleCampaignStatus(camp.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${
                    isActive
                      ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      : 'bg-blue-600 text-white hover:bg-blue-700'
                  }`}
                >
                  {isActive ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Tạm dừng
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Tiếp tục
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {addToCampaign && (
        <AddLeadsToCampaignModal
          campaign={addToCampaign}
          leads={leads}
          selected={addSelected}
          onSelectedChange={setAddSelected}
          onClose={() => setAddToCampaign(null)}
          onImportClick={() => setImportOpen(true)}
          onAdded={(added, skipped) => {
            setAddToCampaign(null);
            loadCampaigns();
            showToast(
              `Đã thêm ${added} khách hàng vào chiến dịch` +
                (skipped ? ` (bỏ qua ${skipped} khách đã có hoặc không gửi được)` : '')
            );
          }}
        />
      )}

      {importOpen && (
        <ImportLeadsModal onClose={() => setImportOpen(false)} onImported={handleImported} />
      )}

      {toastMsg && (
        <div className="fixed right-5 bottom-5 z-[60] flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toastMsg}
        </div>
      )}
    </div>
  );
}

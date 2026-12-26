'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Clock3, Loader2, Mail, MousePointerClick, Search, Users, Save, Pencil, Plus, Trash2, Pause, Play } from 'lucide-react';

interface CampaignDetail {
  id: string; name: string; status: string; target_type: string;
  sending_account_ids: string[]; schedule_days: number[]; start_hour: number; end_hour: number;
  target_timezone: string; min_delay_seconds: number; max_delay_seconds: number; plain_text_only: boolean;
  cta_text: string | null; cta_url: string | null;
  leads_count: number; sent_count: number; replied_count: number; clicked_count: number;
}
interface Step { id?: string; step_order: number; delay_days: number; subject_template: string; body_template: string; }
interface Account { id: string; email: string; sender_name: string; status: string; }
interface CampaignLead {
  campaign_lead_id: string; email: string; first_name: string; last_name: string; company_name: string;
  lead_status: string; current_step: number; next_send_at: string | null; is_completed: boolean;
  stopped_reason: string | null; clicked_at: string | null; click_count: number; last_sent_at: string | null;
}
interface DetailResponse {
  campaign: CampaignDetail; steps: Step[]; accounts: Account[]; availableAccounts: Account[];
  leads: CampaignLead[]; total: number; page: number; pageSize: number;
}
interface CampaignDraft {
  name: string; sending_account_ids: string[]; schedule_days: number[]; start_hour: number; end_hour: number;
  target_timezone: string; min_delay_seconds: number; max_delay_seconds: number; plain_text_only: boolean;
  cta_text: string; cta_url: string; steps: Step[];
}

const weekdays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const dateTime = (value: string | null) => value
  ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
  : '—';
const fieldClass = 'mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100';

function leadState(row: CampaignLead): { text: string; color: string } {
  if (row.stopped_reason === 'replied' || row.lead_status === 'replied' || row.lead_status === 'interested') return { text: 'Đã phản hồi', color: 'bg-emerald-50 text-emerald-700' };
  if (row.stopped_reason?.includes('bounce') || row.lead_status === 'bounced') return { text: 'Email lỗi', color: 'bg-red-50 text-red-700' };
  if (row.lead_status === 'unsubscribed') return { text: 'Đã hủy nhận', color: 'bg-slate-100 text-slate-600' };
  if (row.is_completed) return { text: 'Hoàn tất chuỗi', color: 'bg-blue-50 text-blue-700' };
  if (row.current_step > 0) return { text: 'Đang theo chuỗi', color: 'bg-indigo-50 text-indigo-700' };
  return { text: 'Chờ gửi', color: 'bg-amber-50 text-amber-700' };
}

export function CampaignDetailView({ campaignId }: { campaignId: string }) {
  const [data, setData] = useState<DetailResponse | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CampaignDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [saveSuccess, setSaveSuccess] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const refresh = useCallback(() => setRevision((n) => n + 1), []);
  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page), pageSize: '50', q: search });
    fetch(`/api/campaigns/${campaignId}?${params}`, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Không tải được chiến dịch');
        setData(body);
        setError('');
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message || 'Có lỗi xảy ra'); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [campaignId, page, search, revision]);

  const details = data?.campaign;
  const maxPage = Math.max(1, Math.ceil((data?.total || 0) / (data?.pageSize || 50)));

  const beginEdit = () => {
    if (!details || !data) return;
    setDraft({
      name: details.name,
      sending_account_ids: [...details.sending_account_ids],
      schedule_days: [...(details.schedule_days || [])],
      start_hour: details.start_hour,
      end_hour: details.end_hour,
      target_timezone: details.target_timezone,
      min_delay_seconds: details.min_delay_seconds,
      max_delay_seconds: details.max_delay_seconds,
      plain_text_only: details.plain_text_only,
      cta_text: data.campaign.cta_text || 'Xem trên Vexim Trade',
      cta_url: data.campaign.cta_url || '',
      steps: data.steps.map(({ step_order, delay_days, subject_template, body_template }) => ({ step_order, delay_days, subject_template, body_template })),
    });
    setSaveError('');
    setSaveSuccess('');
    setEditing(true);
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    setSaveError('');
    setSaveSuccess('');
    try {
      const res = await fetch(`/api/campaigns/${campaignId}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Không lưu được thay đổi');
      setEditing(false);
      setDraft(null);
      setSaveSuccess('Đã lưu thay đổi. Nội dung mới áp dụng cho các email chưa gửi.');
      refresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Có lỗi xảy ra khi lưu');
    } finally {
      setSaving(false);
    }
  };

  const toggleStatus = async () => {
    if (!details) return;
    setStatusBusy(true);
    try {
      const res = await fetch('/api/campaigns', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: campaignId, status: details.status === 'active' ? 'paused' : 'active' }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'Không cập nhật được trạng thái');
      setSaveSuccess(details.status === 'active' ? 'Đã tạm dừng chiến dịch.' : 'Đã tiếp tục chiến dịch.');
      refresh();
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Không cập nhật được trạng thái');
    } finally {
      setStatusBusy(false);
    }
  };

  const updateDraft = <K extends keyof CampaignDraft>(key: K, value: CampaignDraft[K]) => {
    setDraft((current) => current ? { ...current, [key]: value } : current);
  };

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
      <Link href="/campaigns" className="inline-flex items-center gap-2 text-sm font-medium text-slate-500 hover:text-blue-700"><ArrowLeft className="h-4 w-4" />Quay lại chiến dịch</Link>
      <section className="mt-4 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:px-7">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Quản lý chiến dịch</p>
            <h1 className="mt-1 break-words text-2xl font-bold text-slate-900">{details?.name || (busy ? 'Đang tải...' : 'Chiến dịch')}</h1>
            {details && <p className="mt-1 text-sm text-slate-500">{details.status === 'active' ? 'Đang chạy' : 'Tạm dừng'} · {details.target_type === 'buyer' ? 'Buyer quốc tế' : 'Supplier Việt Nam'}</p>}
          </div>
          {!editing && details && <div className="flex flex-wrap gap-2"><button type="button" disabled={statusBusy} onClick={toggleStatus} className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold disabled:opacity-50 ${details.status === 'active' ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50' : 'border-blue-600 bg-blue-600 text-white hover:bg-blue-700'}`}>{statusBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : details.status === 'active' ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}{details.status === 'active' ? 'Tạm dừng' : 'Tiếp tục'}</button><button type="button" onClick={beginEdit} className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"><Pencil className="h-4 w-4" />Chỉnh sửa chiến dịch</button></div>}
        </header>

        <div className="space-y-6 p-5 sm:p-7">
          {busy && !data ? <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />Đang tải dữ liệu...</div> : error ? <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div> : details && data && <>
            {saveSuccess && <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{saveSuccess}</div>}
            {saveError && !editing && <div className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{saveError}</div>}
            {editing && draft && <section className="rounded-2xl border border-blue-200 bg-blue-50/40 p-4 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-bold text-slate-900">Chỉnh sửa cấu hình & nội dung</h2><p className="mt-1 text-xs text-slate-500">Nội dung đã thay đổi sẽ dùng cho các email chưa gửi.</p></div><div className="flex gap-2"><button type="button" onClick={() => { setEditing(false); setDraft(null); }} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700">Hủy</button><button type="button" disabled={saving} onClick={save} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Save className="h-4 w-4" />{saving ? 'Đang lưu...' : 'Lưu thay đổi'}</button></div></div>
              {saveError && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{saveError}</p>}
              <div className="mt-5 grid gap-4 md:grid-cols-2">
                <label className="text-xs font-semibold text-slate-700">Tên chiến dịch<input className={fieldClass} value={draft.name} maxLength={200} onChange={(e) => updateDraft('name', e.target.value)} /></label>
                <label className="text-xs font-semibold text-slate-700">Múi giờ (IANA)<input className={fieldClass} value={draft.target_timezone} placeholder="America/New_York" onChange={(e) => updateDraft('target_timezone', e.target.value)} /></label>
                <div className="md:col-span-2"><p className="text-xs font-semibold text-slate-700">Ngày gửi</p><div className="mt-2 flex flex-wrap gap-2">{weekdays.map((day, index) => <label key={day} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"><input type="checkbox" checked={draft.schedule_days.includes(index)} onChange={(e) => updateDraft('schedule_days', e.target.checked ? [...draft.schedule_days, index].sort() : draft.schedule_days.filter((d) => d !== index))} />{day}</label>)}</div></div>
                <label className="text-xs font-semibold text-slate-700">Bắt đầu (giờ địa phương)<select className={fieldClass} value={draft.start_hour} onChange={(e) => updateDraft('start_hour', Number(e.target.value))}>{Array.from({ length: 23 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>
                <label className="text-xs font-semibold text-slate-700">Kết thúc (giờ địa phương)<select className={fieldClass} value={draft.end_hour} onChange={(e) => updateDraft('end_hour', Number(e.target.value))}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}</select></label>
                <label className="text-xs font-semibold text-slate-700">Nghỉ tối thiểu giữa email (giây)<input type="number" min={30} value={draft.min_delay_seconds} className={fieldClass} onChange={(e) => updateDraft('min_delay_seconds', Number(e.target.value))} /></label>
                <label className="text-xs font-semibold text-slate-700">Nghỉ tối đa giữa email (giây)<input type="number" min={30} value={draft.max_delay_seconds} className={fieldClass} onChange={(e) => updateDraft('max_delay_seconds', Number(e.target.value))} /></label>
                <div className="md:col-span-2"><p className="text-xs font-semibold text-slate-700">Hộp thư gửi</p><div className="mt-2 grid gap-2 sm:grid-cols-2">{data.availableAccounts.map((account) => <label key={account.id} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs"><input type="checkbox" checked={draft.sending_account_ids.includes(account.id)} onChange={(e) => updateDraft('sending_account_ids', e.target.checked ? [...draft.sending_account_ids, account.id] : draft.sending_account_ids.filter((id) => id !== account.id))} /><span className="truncate">{account.email}</span><span className={`ml-auto ${account.status === 'active' ? 'text-emerald-700' : 'text-amber-700'}`}>{account.status === 'active' ? 'Hoạt động' : account.status === 'error' ? 'Lỗi' : 'Tạm dừng'}</span></label>)}</div>{data.availableAccounts.length === 0 && <p className="mt-2 text-xs text-amber-700">Không có hộp thư gửi đang hoạt động.</p>}</div>
                <label className="flex items-center gap-2 text-xs text-slate-700 md:col-span-2"><input type="checkbox" checked={draft.plain_text_only} onChange={(e) => updateDraft('plain_text_only', e.target.checked)} />Chỉ gửi email dạng văn bản thuần (không có nút/link theo dõi)</label>
                {!draft.plain_text_only && <><label className="text-xs font-semibold text-slate-700">Chữ trên nút CTA<input maxLength={80} className={fieldClass} value={draft.cta_text} onChange={(e) => updateDraft('cta_text', e.target.value)} /></label><label className="text-xs font-semibold text-slate-700">Đường dẫn nút CTA<input type="url" className={fieldClass} value={draft.cta_url} onChange={(e) => updateDraft('cta_url', e.target.value)} placeholder="https://..." /></label></>}
              </div>
              <div className="mt-6 space-y-4"><div className="flex items-center justify-between"><h3 className="text-sm font-bold text-slate-900">Nội dung chuỗi email</h3><button type="button" disabled={draft.steps.length >= 10} onClick={() => updateDraft('steps', [...draft.steps, { step_order: draft.steps.length + 1, delay_days: 1, subject_template: '', body_template: '' }])} className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-700 disabled:opacity-40"><Plus className="h-4 w-4" />Thêm email</button></div>
                {draft.steps.map((step, index) => <div key={index} className="rounded-xl border border-slate-200 bg-white p-4"><div className="mb-3 flex items-center justify-between"><h4 className="text-sm font-bold text-blue-700">Email {index + 1}</h4><div className="flex items-center gap-3">{index > 0 && <label className="text-[11px] text-slate-500">Chờ <input aria-label={`Số ngày chờ email ${index + 1}`} type="number" min={1} max={60} value={step.delay_days} onChange={(e) => updateDraft('steps', draft.steps.map((s, i) => i === index ? { ...s, delay_days: Number(e.target.value) } : s))} className="w-16 rounded border border-slate-200 px-2 py-1 text-xs" /> ngày</label>}<button type="button" disabled={draft.steps.length <= 1} onClick={() => updateDraft('steps', draft.steps.filter((_, i) => i !== index).map((s, i) => ({ ...s, step_order: i + 1 })))} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30" aria-label={`Xóa email ${index + 1}`}><Trash2 className="h-4 w-4" /></button></div></div>
                  <label className="block text-xs font-semibold text-slate-700">Tiêu đề{index > 0 && <span className="font-normal text-slate-400"> (để trống để trả lời tiếp thread)</span>}<input maxLength={500} value={step.subject_template} onChange={(e) => updateDraft('steps', draft.steps.map((s, i) => i === index ? { ...s, subject_template: e.target.value } : s))} className={fieldClass} /></label>
                  <label className="mt-3 block text-xs font-semibold text-slate-700">Nội dung<textarea maxLength={20000} rows={5} value={step.body_template} onChange={(e) => updateDraft('steps', draft.steps.map((s, i) => i === index ? { ...s, body_template: e.target.value } : s))} className={`${fieldClass} resize-y font-normal`} /></label>
                </div>)}
              </div>
            </section>}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[
              { icon: Users, label: 'Khách trong chiến dịch', value: details.leads_count },
              { icon: Mail, label: 'Đã gửi', value: `${details.sent_count} / ${details.leads_count}` },
              { icon: MousePointerClick, label: 'Lượt bấm', value: details.clicked_count },
              { icon: CheckCircle2, label: 'Phản hồi', value: details.replied_count },
            ].map((item) => <div key={item.label} className="rounded-xl border border-slate-200 p-3.5"><div className="flex items-center gap-2 text-xs text-slate-500"><item.icon className="h-4 w-4" />{item.label}</div><div className="mt-2 text-xl font-bold text-slate-900">{item.value}</div></div>)}</div>

            {!editing && <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4"><h2 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Clock3 className="h-4 w-4 text-blue-600" />Lịch gửi & hộp thư</h2><p className="mt-3 text-sm text-slate-700">{(details.schedule_days || []).map((d) => weekdays[d]).join(', ') || '—'} · {details.start_hour}:00–{details.end_hour}:00</p><p className="mt-1 text-xs text-slate-500">Múi giờ: {details.target_timezone} · Nghỉ {details.min_delay_seconds}–{details.max_delay_seconds} giây giữa email</p><div className="mt-3 space-y-1.5">{data.accounts.map((account) => <div key={account.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"><span className="truncate text-slate-700">{account.email}</span><span className={account.status === 'active' ? 'text-emerald-700' : 'text-amber-700'}>{account.status === 'active' ? 'Hoạt động' : account.status}</span></div>)}</div></div>
              <div className="rounded-xl border border-slate-200 p-4"><h2 className="text-sm font-bold text-slate-900">Nội dung chiến dịch · {data.steps.length} email</h2><div className="mt-3 space-y-3">{data.steps.map((step) => <article key={step.id} className="rounded-lg bg-slate-50 p-3"><div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-blue-700">Email {step.step_order}</span><span className="text-[11px] text-slate-500">{step.step_order === 1 ? 'Gửi đầu tiên' : `Sau ${step.delay_days} ngày`}</span></div><p className="mt-1 whitespace-pre-wrap text-xs font-semibold text-slate-800">{step.subject_template || '(Nối tiếp tiêu đề email trước)'}</p><p className="mt-2 whitespace-pre-wrap text-xs text-slate-600">{step.body_template}</p></article>)}</div></div>
            </div>}

            <section className="overflow-hidden rounded-xl border border-slate-200"><div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-sm font-bold text-slate-900">Khách hàng trong chiến dịch</h2><p className="mt-0.5 text-xs text-slate-500">{data.total} khách · trạng thái từng người</p></div><label className="relative block sm:w-72"><Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Tìm email hoặc công ty..." className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm outline-none focus:border-blue-500" /></label></div>
              <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-xs"><thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3 font-semibold">Khách hàng</th><th className="px-4 py-3 font-semibold">Trạng thái</th><th className="px-4 py-3 font-semibold">Bước</th><th className="px-4 py-3 font-semibold">Gửi gần nhất</th><th className="px-4 py-3 font-semibold">Lịch tiếp theo</th><th className="px-4 py-3 font-semibold">Bấm link</th></tr></thead><tbody className="divide-y divide-slate-100">{data.leads.map((row) => { const state = leadState(row); return <tr key={row.campaign_lead_id} className="hover:bg-slate-50"><td className="px-4 py-3"><div className="font-medium text-slate-900">{[row.first_name, row.last_name].filter(Boolean).join(' ') || row.email}</div><div className="text-slate-500">{row.email}{row.company_name ? ` · ${row.company_name}` : ''}</div></td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 font-medium ${state.color}`}>{state.text}</span>{row.stopped_reason && row.stopped_reason !== 'replied' && <div className="mt-1 text-[10px] text-slate-500">{row.stopped_reason}</div>}</td><td className="px-4 py-3">{row.current_step}/{data.steps.length}</td><td className="px-4 py-3">{dateTime(row.last_sent_at)}</td><td className="px-4 py-3">{row.is_completed ? '—' : dateTime(row.next_send_at)}</td><td className="px-4 py-3">{row.click_count || 0}</td></tr>; })}{data.leads.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Không tìm thấy khách hàng phù hợp.</td></tr>}</tbody></table></div>
              <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500"><span>Trang {page} / {maxPage}</span><div className="flex gap-2"><button type="button" disabled={page <= 1 || busy} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Trước</button><button type="button" disabled={page >= maxPage || busy} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Tiếp</button></div></div>
            </section>
          </>}
        </div>
      </section>
    </main>
  );
}

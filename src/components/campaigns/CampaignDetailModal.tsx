'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Clock3, Loader2, Mail, MousePointerClick, Search, Users, X } from 'lucide-react';
import type { Campaign } from '@/lib/types';

interface CampaignDetail {
  id: string;
  name: string;
  status: string;
  target_type: string;
  sending_account_ids: string[];
  schedule_days: number[];
  start_hour: number;
  end_hour: number;
  target_timezone: string;
  min_delay_seconds: number;
  max_delay_seconds: number;
  plain_text_only: boolean;
  leads_count: number;
  sent_count: number;
  replied_count: number;
  clicked_count: number;
}
interface Step { id: string; step_order: number; delay_days: number; subject_template: string; body_template: string; }
interface Account { id: string; email: string; sender_name: string; status: string; }
interface CampaignLead {
  campaign_lead_id: string;
  email: string;
  first_name: string;
  last_name: string;
  company_name: string;
  lead_status: string;
  current_step: number;
  next_send_at: string | null;
  is_completed: boolean;
  stopped_reason: string | null;
  clicked_at: string | null;
  click_count: number;
  last_sent_at: string | null;
}
interface DetailResponse {
  campaign: CampaignDetail;
  steps: Step[];
  accounts: Account[];
  leads: CampaignLead[];
  total: number;
  page: number;
  pageSize: number;
}

const weekdays = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const dateTime = (value: string | null) => value
  ? new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' })
  : '—';

function leadState(row: CampaignLead): { text: string; color: string } {
  if (row.stopped_reason === 'replied' || row.lead_status === 'replied' || row.lead_status === 'interested') return { text: 'Đã phản hồi', color: 'bg-emerald-50 text-emerald-700' };
  if (row.stopped_reason?.includes('bounce') || row.lead_status === 'bounced') return { text: 'Email lỗi', color: 'bg-red-50 text-red-700' };
  if (row.lead_status === 'unsubscribed') return { text: 'Đã hủy nhận', color: 'bg-slate-100 text-slate-600' };
  if (row.is_completed) return { text: 'Hoàn tất chuỗi', color: 'bg-blue-50 text-blue-700' };
  if (row.current_step > 0) return { text: 'Đang theo chuỗi', color: 'bg-indigo-50 text-indigo-700' };
  return { text: 'Chờ gửi', color: 'bg-amber-50 text-amber-700' };
}

export function CampaignDetailModal({ campaign, onClose }: { campaign: Campaign; onClose: () => void }) {
  const [data, setData] = useState<DetailResponse | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page), pageSize: '50', q: search });
    fetch(`/api/campaigns/${campaign.id}?${params}`, { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error || 'Không tải được chi tiết chiến dịch');
        setData(body);
        setError('');
      })
      .catch((err) => { if (err.name !== 'AbortError') setError(err.message || 'Có lỗi xảy ra'); })
      .finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [campaign.id, page, search]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const details = data?.campaign;
  const maxPage = Math.max(1, Math.ceil((data?.total || 0) / (data?.pageSize || 50)));

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-3 sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="campaign-detail-title" className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <header className="flex items-start justify-between border-b border-slate-200 px-5 py-4 sm:px-7">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-blue-600">Chi tiết chiến dịch</p>
            <h2 id="campaign-detail-title" className="mt-1 truncate text-xl font-bold text-slate-900">{details?.name || campaign.name}</h2>
            {details && <p className="mt-1 text-sm text-slate-500">{details.status === 'active' ? 'Đang chạy' : 'Tạm dừng'} · {details.target_type === 'buyer' ? 'Buyer quốc tế' : 'Supplier Việt Nam'}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"><X className="h-5 w-5" /></button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-7">
          {busy && !data ? <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><Loader2 className="h-5 w-5 animate-spin" />Đang tải dữ liệu...</div> : error ? <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div> : details && <div className="space-y-6">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              {[
                { icon: Users, label: 'Khách trong chiến dịch', value: details.leads_count },
                { icon: Mail, label: 'Đã gửi', value: `${details.sent_count} / ${details.leads_count}` },
                { icon: MousePointerClick, label: 'Lượt bấm', value: details.clicked_count },
                { icon: CheckCircle2, label: 'Phản hồi', value: details.replied_count },
              ].map((item) => <div key={item.label} className="rounded-xl border border-slate-200 p-3.5"><div className="flex items-center gap-2 text-xs text-slate-500"><item.icon className="h-4 w-4" />{item.label}</div><div className="mt-2 text-xl font-bold text-slate-900">{item.value}</div></div>)}
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Clock3 className="h-4 w-4 text-blue-600" />Lịch gửi & hộp thư</h3>
                <p className="mt-3 text-sm text-slate-700">{(details.schedule_days || []).map((d) => weekdays[d]).join(', ') || '—'} · {details.start_hour}:00–{details.end_hour}:00</p>
                <p className="mt-1 text-xs text-slate-500">Múi giờ: {details.target_timezone} · Nghỉ {details.min_delay_seconds}–{details.max_delay_seconds} giây giữa các email</p>
                <div className="mt-3 space-y-1.5">{(data.accounts || []).map((account) => <div key={account.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"><span className="truncate text-slate-700">{account.email}</span><span className={account.status === 'active' ? 'text-emerald-700' : 'text-amber-700'}>{account.status === 'active' ? 'Hoạt động' : account.status}</span></div>)}</div>
              </div>
              <div className="rounded-xl border border-slate-200 p-4">
                <h3 className="text-sm font-bold text-slate-900">Chuỗi email ({data.steps.length} bước)</h3>
                <div className="mt-3 space-y-3">{data.steps.map((step) => <div key={step.id} className="rounded-lg bg-slate-50 p-3"><div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-blue-700">Email {step.step_order}</span><span className="text-[11px] text-slate-500">{step.step_order === 1 ? 'Gửi đầu tiên' : `Sau ${step.delay_days} ngày`}</span></div><p className="mt-1 text-xs font-semibold text-slate-800">{step.subject_template || '(Nối tiếp tiêu đề email trước)'}</p><p className="mt-1 line-clamp-3 whitespace-pre-wrap text-xs text-slate-600">{step.body_template}</p></div>)}</div>
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div><h3 className="text-sm font-bold text-slate-900">Khách hàng trong chiến dịch</h3><p className="mt-0.5 text-xs text-slate-500">{data.total} khách · trạng thái gửi theo từng người</p></div>
                <label className="relative block sm:w-72"><Search className="absolute top-2.5 left-3 h-4 w-4 text-slate-400" /><input value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} placeholder="Tìm email hoặc công ty..." className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm outline-none focus:border-blue-500" /></label>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500"><tr><th className="px-4 py-3 font-semibold">Khách hàng</th><th className="px-4 py-3 font-semibold">Trạng thái chiến dịch</th><th className="px-4 py-3 font-semibold">Bước</th><th className="px-4 py-3 font-semibold">Gửi gần nhất</th><th className="px-4 py-3 font-semibold">Lịch tiếp theo</th><th className="px-4 py-3 font-semibold">Bấm link</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{data.leads.map((row) => { const state = leadState(row); return <tr key={row.campaign_lead_id} className="hover:bg-slate-50"><td className="px-4 py-3"><div className="font-medium text-slate-900">{[row.first_name, row.last_name].filter(Boolean).join(' ') || row.email}</div><div className="text-slate-500">{row.email}{row.company_name ? ` · ${row.company_name}` : ''}</div></td><td className="px-4 py-3"><span className={`rounded-full px-2 py-1 font-medium ${state.color}`}>{state.text}</span>{row.stopped_reason && row.stopped_reason !== 'replied' && <div className="mt-1 text-[10px] text-slate-500">{row.stopped_reason}</div>}</td><td className="px-4 py-3">{row.current_step}/{data.steps.length}</td><td className="px-4 py-3">{dateTime(row.last_sent_at)}</td><td className="px-4 py-3">{row.is_completed ? '—' : dateTime(row.next_send_at)}</td><td className="px-4 py-3">{row.click_count || 0}</td></tr>; })}
                  {data.leads.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">Không tìm thấy khách hàng phù hợp.</td></tr>}</tbody>
                </table>
              </div>
              <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-xs text-slate-500"><span>Trang {page} / {maxPage}</span><div className="flex gap-2"><button type="button" disabled={page <= 1 || busy} onClick={() => setPage((p) => p - 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Trước</button><button type="button" disabled={page >= maxPage || busy} onClick={() => setPage((p) => p + 1)} className="rounded-lg border border-slate-200 px-3 py-1.5 disabled:opacity-40">Tiếp</button></div></div>
            </div>
          </div>}
        </div>
      </section>
    </div>
  );
}

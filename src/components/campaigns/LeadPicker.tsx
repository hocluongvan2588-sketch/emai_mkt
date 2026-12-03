'use client';

import { useMemo, useState } from 'react';
import { Search, Upload } from 'lucide-react';
import type { Lead, LeadRoleType, LeadStatus } from '@/lib/types';

const VISIBLE_LIMIT = 200;

/** Trạng thái không thể gửi tiếp: không hiển thị trong bộ chọn. */
const UNSENDABLE: LeadStatus[] = ['bounced', 'unsubscribed'];

const STATUS_LABEL: Record<LeadStatus, string> = {
  new: 'Mới',
  contacted: 'Đang gửi',
  replied: 'Đã phản hồi',
  interested: 'Quan tâm',
  onboarded_b2b: 'Đã lên sàn B2B',
  bounced: 'Lỗi mail',
  unsubscribed: 'Hủy nhận',
};

export function LeadPicker({
  leads,
  role,
  selected,
  onChange,
  onImportClick,
}: {
  leads: Lead[];
  role: LeadRoleType | 'all';
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  onImportClick?: () => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'new' | 'all'>('new');

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return leads.filter((l) => {
      if (UNSENDABLE.includes(l.status)) return false;
      if (role !== 'all' && l.role_type !== role) return false;
      if (statusFilter === 'new' && l.status !== 'new') return false;
      if (!q) return true;
      return [l.email, l.company_name, l.first_name, l.last_name, l.hs_code, l.product_category, l.country]
        .some((v) => (v || '').toLowerCase().includes(q));
    });
  }, [leads, role, statusFilter, search]);

  const selectedInView = filtered.filter((l) => selected.has(l.id)).length;
  const allInViewSelected = filtered.length > 0 && selectedInView === filtered.length;

  const toggleAll = () => {
    const next = new Set(selected);
    if (allInViewSelected) filtered.forEach((l) => next.delete(l.id));
    else filtered.forEach((l) => next.add(l.id));
    onChange(next);
  };

  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };

  const visible = filtered.slice(0, VISIBLE_LIMIT);

  return (
    <div className="rounded-xl border border-slate-200">
      <div className="flex flex-col gap-2 border-b border-slate-100 p-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Lọc theo công ty, email, mã HS, ngành hàng, quốc gia..."
            className="w-full rounded-lg border border-slate-200 py-1.5 pr-3 pl-9 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'new' | 'all')}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
        >
          <option value="new">Chỉ khách chưa liên hệ</option>
          <option value="all">Tất cả khách còn gửi được</option>
        </select>
        {onImportClick && (
          <button
            type="button"
            onClick={onImportClick}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5" />
            Import CSV/Excel
          </button>
        )}
      </div>

      <label className="flex cursor-pointer items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2 text-xs">
        <span className="flex items-center gap-2 font-semibold text-slate-700">
          <input
            type="checkbox"
            checked={allInViewSelected}
            disabled={filtered.length === 0}
            onChange={toggleAll}
            className="h-4 w-4 rounded"
          />
          Chọn tất cả {filtered.length.toLocaleString('vi-VN')} khách khớp bộ lọc
        </span>
        <span className="text-slate-500">
          Đã chọn <b className="text-blue-700">{selected.size.toLocaleString('vi-VN')}</b>
        </span>
      </label>

      <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-500">
            {leads.length === 0
              ? 'Danh bạ chưa có khách hàng. Bấm Import CSV/Excel để thêm danh sách.'
              : statusFilter === 'new'
                ? 'Không có khách chưa liên hệ khớp bộ lọc. Thử chọn "Tất cả khách còn gửi được".'
                : 'Không có khách nào khớp bộ lọc.'}
          </div>
        ) : (
          visible.map((l) => (
            <label key={l.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
              <input
                type="checkbox"
                checked={selected.has(l.id)}
                onChange={() => toggle(l.id)}
                className="h-4 w-4 shrink-0 rounded"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium text-slate-900">
                  {l.company_name || l.email}
                </div>
                <div className="truncate text-xs text-slate-500">
                  {[l.first_name, l.last_name].filter(Boolean).join(' ')}
                  {(l.first_name || l.last_name) && ' · '}
                  {l.email}
                </div>
              </div>
              <div className="hidden shrink-0 text-right text-xs text-slate-500 sm:block">
                {l.hs_code && <div className="font-mono">HS {l.hs_code}</div>}
                <div>
                  {l.country} · {STATUS_LABEL[l.status] || l.status}
                </div>
              </div>
            </label>
          ))
        )}
        {filtered.length > VISIBLE_LIMIT && (
          <div className="px-3 py-2 text-center text-xs text-slate-500">
            Đang hiển thị {VISIBLE_LIMIT} / {filtered.length.toLocaleString('vi-VN')} khách. Dùng ô lọc để thu hẹp, hoặc
            bấm &quot;Chọn tất cả&quot; để chọn toàn bộ.
          </div>
        )}
      </div>
    </div>
  );
}

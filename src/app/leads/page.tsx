'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search, Filter, Building2, Plus, Upload, CheckCircle2 } from 'lucide-react';
import { Lead, LeadStatus } from '@/lib/types';
import { AddLeadModal } from '@/components/leads/AddLeadModal';
import { ImportLeadsModal } from '@/components/leads/ImportLeadsModal';

const STATUS_BADGE: Record<LeadStatus, { label: string; className: string }> = {
  new: { label: 'Mới', className: 'bg-slate-100 text-slate-700' },
  contacted: { label: 'Đang gửi', className: 'bg-blue-100 text-blue-700' },
  replied: { label: 'Đã phản hồi', className: 'bg-amber-100 text-amber-800' },
  interested: { label: 'Quan tâm', className: 'bg-violet-100 text-violet-700' },
  onboarded_b2b: { label: 'Đã lên sàn B2B', className: 'bg-emerald-100 text-emerald-700' },
  bounced: { label: 'Lỗi mail', className: 'bg-rose-100 text-rose-700' },
  unsubscribed: { label: 'Hủy nhận', className: 'bg-slate-200 text-slate-600' },
};

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'buyer' | 'supplier'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [loaded, setLoaded] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const loadLeads = useCallback(() => {
    return fetch('/api/leads')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.leads)) setLeads(data.leads);
      })
      .catch(console.error)
      .finally(() => setLoaded(true));
  }, []);

  useEffect(() => {
    loadLeads();
  }, [loadLeads]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const filteredLeads = useMemo(() => {
    const q = search.toLowerCase().trim();
    return leads.filter((lead) => {
      if (roleFilter !== 'all' && lead.role_type !== roleFilter) return false;
      if (statusFilter !== 'all' && lead.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (lead.company_name || '').toLowerCase().includes(q) ||
        lead.email.toLowerCase().includes(q) ||
        (lead.first_name || '').toLowerCase().includes(q) ||
        (lead.last_name || '').toLowerCase().includes(q) ||
        (lead.hs_code || '').toLowerCase().includes(q) ||
        (lead.product_category || '').toLowerCase().includes(q)
      );
    });
  }, [leads, search, roleFilter, statusFilter]);

  return (
    <div className="space-y-6">
      {toastMsg && (
        <div className="fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toastMsg}
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Danh bạ Khách hàng (Leads CRM)
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Quản lý tập trung dữ liệu Buyer Mỹ/Quốc tế và Supplier Việt Nam theo mã HS và trạng thái chăm sóc.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <button
            onClick={() => setShowImport(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50"
          >
            <Upload className="h-4 w-4 text-slate-500" />
            Import CSV/Excel
          </button>
          <button
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            Thêm khách hàng
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên công ty, email, mã HS, ngành hàng..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-4 pl-10 text-sm focus:border-blue-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500">
            <Filter className="h-3.5 w-3.5" />
            Lọc:
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | 'buyer' | 'supplier')}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">Tất cả vai trò</option>
            <option value="buyer">Buyer Quốc tế</option>
            <option value="supplier">Supplier Việt Nam</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="new">Mới</option>
            <option value="contacted">Đang gửi</option>
            <option value="replied">Đã phản hồi</option>
            <option value="interested">Quan tâm</option>
            <option value="onboarded_b2b">Đã lên sàn B2B</option>
            <option value="bounced">Lỗi mail</option>
          </select>
        </div>
      </div>

      {/* Data Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Công ty &amp; Liên hệ</th>
                <th className="px-4 py-3.5">Vai trò</th>
                <th className="px-4 py-3.5">Mã HS &amp; Ngành hàng</th>
                <th className="px-4 py-3.5">Ghi chú hải quan / Năng lực</th>
                <th className="px-5 py-3.5">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLeads.map((lead) => {
                const badge = STATUS_BADGE[lead.status] || STATUS_BADGE.new;
                const isBuyer = lead.role_type === 'buyer';
                return (
                  <tr key={lead.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                          <Building2 className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">{lead.company_name}</div>
                          <div className="text-xs text-slate-500">
                            {lead.first_name} {lead.last_name} · {lead.email}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          isBuyer
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-orange-50 text-orange-700'
                        }`}
                      >
                        {isBuyer ? `Buyer (${lead.country})` : 'Supplier VN'}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <div className="font-mono text-xs font-semibold text-slate-800">
                        HS {lead.hs_code}
                      </div>
                      <div className="text-xs text-slate-500">{lead.product_category}</div>
                    </td>
                    <td className="max-w-xs px-4 py-4 text-xs text-slate-600">
                      {lead.customs_note}
                    </td>
                    <td className="px-5 py-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {loaded && filteredLeads.length === 0 && (
          <div className="px-5 py-12 text-center">
            {leads.length === 0 ? (
              <>
                <div className="text-sm font-semibold text-slate-700">Danh bạ chưa có khách hàng nào</div>
                <p className="mt-1 text-xs text-slate-500">
                  Thêm từng khách hàng hoặc import cả danh sách từ file CSV.
                </p>
                <div className="mt-4 flex justify-center gap-2.5">
                  <button
                    onClick={() => setShowImport(true)}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Import CSV/Excel
                  </button>
                  <button
                    onClick={() => setShowAdd(true)}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm khách hàng
                  </button>
                </div>
              </>
            ) : (
              <div className="text-sm text-slate-500">Không có khách hàng nào khớp với bộ lọc.</div>
            )}
          </div>
        )}
        {leads.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            Hiển thị {filteredLeads.length.toLocaleString('vi-VN')} / {leads.length.toLocaleString('vi-VN')} khách hàng
          </div>
        )}
      </div>

      {showAdd && (
        <AddLeadModal
          onClose={() => setShowAdd(false)}
          onCreated={(lead) => {
            setLeads((prev) => [lead, ...prev]);
            setShowAdd(false);
            showToast(`Đã thêm ${lead.email} vào danh bạ`);
          }}
        />
      )}

      {showImport && (
        <ImportLeadsModal onClose={() => setShowImport(false)} onImported={() => loadLeads()} />
      )}
    </div>
  );
}

'use client';

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  Search,
  Filter,
  Building2,
  Plus,
  Upload,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  MousePointerClick,
  Trash2,
} from 'lucide-react';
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

const PAGE_SIZES = [25, 50, 100];
const PAGE_SIZE_KEY = 'leads_page_size';

function readPageSize(): number {
  try {
    const v = Number(localStorage.getItem(PAGE_SIZE_KEY));
    return PAGE_SIZES.includes(v) ? v : 50;
  } catch {
    return 50;
  }
}

function subscribeStorage(cb: () => void) {
  window.addEventListener('storage', cb);
  return () => window.removeEventListener('storage', cb);
}

/** Danh sách số trang hiển thị: 1 … 4 5 6 … 20 */
function pageList(current: number, last: number): (number | '…')[] {
  if (last <= 7) return Array.from({ length: last }, (_, i) => i + 1);
  const pages = new Set([1, last, current - 1, current, current + 1]);
  const sorted = [...pages].filter((n) => n >= 1 && n <= last).sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1] > 1) out.push('…');
    out.push(n);
  });
  return out;
}

export default function LeadsPage() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'buyer' | 'supplier'>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [page, setPage] = useState(1);
  // Số dòng mỗi trang: lấy lựa chọn đã lưu trên trình duyệt, chọn mới thì ghi đè
  const savedPageSize = useSyncExternalStore(subscribeStorage, readPageSize, () => 50);
  const [chosenPageSize, setChosenPageSize] = useState<number | null>(null);
  const pageSize = chosenPageSize ?? savedPageSize;
  const [total, setTotal] = useState(0);
  const [totalAll, setTotalAll] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [loadedKey, setLoadedKey] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [bulkDeleting, setBulkDeleting] = useState(false);

  // Gõ tìm kiếm: đợi ngừng gõ 300ms rồi mới tải, và quay về trang 1
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [search]);

  const requestKey = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
    if (query) params.set('q', query);
    if (roleFilter !== 'all') params.set('role', roleFilter);
    if (statusFilter !== 'all') params.set('status', statusFilter);
    return params.toString() + '#' + reloadKey;
  }, [page, pageSize, query, roleFilter, statusFilter, reloadKey]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let cancelled = false;
    fetch('/api/leads?' + requestKey.split('#')[0])
      .then((res) => res.json())
      .then((data) => {
        if (cancelled || !Array.isArray(data.leads)) return;
        setLeads(data.leads);
        setTotal(data.total || 0);
        setTotalAll(data.total_all || 0);
        if (data.page && data.page !== page) setPage(data.page);
      })
      .catch(console.error)
      .finally(() => {
        if (cancelled) return;
        setLoadedKey(requestKey);
        setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
    // page đọc trong callback chỉ để so với trang máy chủ trả về
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestKey]);

  const loadLeads = useCallback(() => {
    setSelectedIds([]);
    setReloadKey((k) => k + 1);
  }, []);

  const changePageSize = (size: number) => {
    setChosenPageSize(size);
    setPage(1);
    setSelectedIds([]);
    try {
      localStorage.setItem(PAGE_SIZE_KEY, String(size));
    } catch {
      // trình duyệt chặn lưu trữ: chỉ áp dụng cho lần xem này
    }
  };

  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const visibleIds = leads.map((l) => l.id);
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...visibleIds])]);
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const deleteOne = async (lead: Lead) => {
    if (
      !confirm(
        `Xóa khách hàng "${lead.email}" khỏi danh bạ?\nLưu ý: Khách hàng này cũng sẽ bị gỡ khỏi các chiến dịch và lịch sử email liên quan.`
      )
    ) {
      return;
    }
    setDeletingId(lead.id);
    try {
      const res = await fetch('/api/leads?id=' + encodeURIComponent(lead.id), {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Không xóa được khách hàng');
        return;
      }
      setSelectedIds((prev) => prev.filter((x) => x !== lead.id));
      loadLeads();
      showToast(`Đã xóa ${lead.email}`);
    } catch {
      showToast('Không kết nối được tới máy chủ');
    } finally {
      setDeletingId(null);
    }
  };

  const deleteSelected = async () => {
    if (selectedIds.length === 0) return;
    if (
      !confirm(
        `Xóa ${selectedIds.length} khách hàng đã chọn khỏi danh bạ?\nLưu ý: Các khách hàng này cũng sẽ bị gỡ khỏi chiến dịch và lịch sử email liên quan.`
      )
    ) {
      return;
    }
    setBulkDeleting(true);
    try {
      const res = await fetch('/api/leads', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedIds }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data.error || 'Không xóa được khách hàng đã chọn');
        return;
      }
      const count = data.deletedCount || selectedIds.length;
      setSelectedIds([]);
      loadLeads();
      showToast(`Đã xóa ${count} khách hàng`);
    } catch {
      showToast('Không kết nối được tới máy chủ');
    } finally {
      setBulkDeleting(false);
    }
  };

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
            placeholder="Tìm theo tên công ty, email, mã HS, ngành hàng, ghi chú..."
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
            onChange={(e) => {
              setRoleFilter(e.target.value as 'all' | 'buyer' | 'supplier');
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            <option value="all">Tất cả vai trò</option>
            <option value="buyer">Buyer Quốc tế</option>
            <option value="supplier">Supplier Việt Nam</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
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
        {selectedIds.length > 0 && (
          <div className="flex items-center justify-between border-b border-slate-100 bg-blue-50/70 px-5 py-2.5 text-xs">
            <span className="font-semibold text-blue-900">
              Đã chọn {selectedIds.length.toLocaleString('vi-VN')} khách hàng
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-600 hover:bg-slate-50"
              >
                Bỏ chọn
              </button>
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={deleteSelected}
                className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {bulkDeleting ? 'Đang xóa...' : `Xóa đã chọn (${selectedIds.length})`}
              </button>
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/70 text-xs font-semibold text-slate-500">
              <tr>
                <th className="w-10 py-3.5 pl-5 pr-2">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    aria-label="Chọn tất cả khách hàng trên trang"
                    className="h-4 w-4 rounded border-slate-300"
                  />
                </th>
                <th className="px-3 py-3.5">Công ty &amp; Liên hệ</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Vai trò</th>
                <th className="px-4 py-3.5">Mã HS &amp; Ngành hàng</th>
                <th className="px-4 py-3.5">Ghi chú hải quan / Năng lực</th>
                <th className="px-4 py-3.5 whitespace-nowrap">Trạng thái</th>
                <th className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {leads.map((lead) => {
                const badge = STATUS_BADGE[lead.status] || STATUS_BADGE.new;
                const isBuyer = lead.role_type === 'buyer';
                const checked = selectedIds.includes(lead.id);
                return (
                  <tr key={lead.id} className={checked ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'}>
                    <td className="py-4 pl-5 pr-2 align-middle">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleSelectOne(lead.id)}
                        aria-label={`Chọn ${lead.email}`}
                        className="h-4 w-4 rounded border-slate-300"
                      />
                    </td>
                    <td className="px-3 py-4">
                      <div className="flex items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                          <Building2 className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="font-semibold text-slate-900">{lead.company_name}</div>
                          <div className="text-xs text-slate-500">
                            {[[lead.first_name, lead.last_name].filter(Boolean).join(' '), lead.email]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-4">
                      <span
                        className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${
                          isBuyer
                            ? 'bg-blue-50 text-blue-700'
                            : 'bg-orange-50 text-orange-700'
                        }`}
                      >
                        {isBuyer ? (lead.country ? `Buyer (${lead.country})` : 'Buyer') : 'Supplier VN'}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      {lead.hs_code && (
                        <div className="font-mono text-xs font-semibold text-slate-800">
                          HS {lead.hs_code}
                        </div>
                      )}
                      <div className="text-xs text-slate-500">{lead.product_category}</div>
                    </td>
                    <td className="max-w-xs px-4 py-4 text-xs text-slate-600">
                      {lead.customs_note}
                    </td>
                    <td className="px-4 py-4">
                      <span
                        title={
                          lead.status === 'contacted'
                            ? 'Đã gửi email trong chiến dịch và đang chờ khách phản hồi'
                            : undefined
                        }
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      {lead.last_clicked_at && (
                        <span
                          className="mt-1 flex w-fit items-center gap-1 rounded-full bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 whitespace-nowrap"
                          title={`Bấm link sàn lúc ${new Date(lead.last_clicked_at).toLocaleString('vi-VN')}`}
                        >
                          <MousePointerClick className="h-3 w-3" />
                          Đã bấm link
                        </span>
                      )}
                    </td>
                    <td className="py-4 pl-3 pr-5 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={deletingId === lead.id}
                        onClick={() => deleteOne(lead)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                        title={`Xóa ${lead.email}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {deletingId === lead.id ? 'Đang xóa...' : 'Xóa'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {loaded && leads.length === 0 && (
          <div className="px-5 py-12 text-center">
            {totalAll === 0 ? (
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
        {total > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-100 px-5 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-3">
              <span>
                Hiển thị {from.toLocaleString('vi-VN')}–{to.toLocaleString('vi-VN')} /{' '}
                {total.toLocaleString('vi-VN')} khách hàng
                {total !== totalAll && ` (danh bạ có ${totalAll.toLocaleString('vi-VN')})`}
              </span>
              <label className="flex items-center gap-1.5">
                Mỗi trang
                <select
                  value={pageSize}
                  onChange={(e) => changePageSize(Number(e.target.value))}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-none"
                >
                  {PAGE_SIZES.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {lastPage > 1 && (
              <nav className="flex items-center gap-1" aria-label="Phân trang">
                <button
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1 || loading}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  aria-label="Trang trước"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                {pageList(page, lastPage).map((n, i) =>
                  n === '…' ? (
                    <span key={`gap-${i}`} className="px-1 text-slate-400">
                      …
                    </span>
                  ) : (
                    <button
                      key={n}
                      onClick={() => setPage(n)}
                      disabled={loading}
                      aria-current={n === page ? 'page' : undefined}
                      className={`min-w-[30px] rounded-lg border px-2 py-1 font-semibold ${
                        n === page
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {n}
                    </button>
                  )
                )}
                <button
                  onClick={() => setPage((p) => Math.min(lastPage, p + 1))}
                  disabled={page >= lastPage || loading}
                  className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-40"
                  aria-label="Trang sau"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </nav>
            )}
          </div>
        )}
      </div>

      {showAdd && (
        <AddLeadModal
          onClose={() => setShowAdd(false)}
          onCreated={(lead) => {
            loadLeads();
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

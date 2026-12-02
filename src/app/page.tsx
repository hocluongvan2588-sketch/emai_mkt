'use client';

import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import {
  Mail,
  MessageSquareReply,
  Flame,
  Building2,
  AlertTriangle,
  CheckCircle2,
  ArrowUpRight,
} from 'lucide-react';
import Link from 'next/link';
import { DailyMetric, SendingAccount } from '@/lib/types';

export default function DashboardPage() {
  const [kpis, setKpis] = useState({
    totalSent: 0,
    replyRate: '0.0',
    interestedCount: 0,
    onboardedCount: 0,
  });
  const [dailyMetrics, setDailyMetrics] = useState<DailyMetric[]>([]);
  const [alertAccounts, setAlertAccounts] = useState<SendingAccount[]>([]);

  useEffect(() => {
    fetch('/api/dashboard')
      .then((res) => res.json())
      .then((data) => {
        if (data.kpis) setKpis(data.kpis);
        if (data.dailyMetrics) setDailyMetrics(data.dailyMetrics);
        if (data.alertAccounts) setAlertAccounts(data.alertAccounts);
      })
      .catch(console.error);
  }, []);

  const KPI_CARDS = [
    {
      title: 'Tổng email đã gửi (Tháng này)',
      value: kpis.totalSent.toLocaleString('vi-VN'),
      change: 'Dữ liệu trực tiếp từ Neon',
      icon: Mail,
      color: 'text-blue-600 bg-blue-50',
    },
    {
      title: 'Tỷ lệ phản hồi (Reply Rate)',
      value: `${kpis.replyRate}%`,
      change: 'Tính trên tổng email đã gửi',
      icon: MessageSquareReply,
      color: 'text-emerald-600 bg-emerald-50',
    },
    {
      title: 'Khách hàng quan tâm',
      value: kpis.interestedCount.toLocaleString('vi-VN'),
      change: 'Trạng thái Quan tâm / Đã phản hồi',
      icon: Flame,
      color: 'text-amber-600 bg-amber-50',
    },
    {
      title: 'Đã kích hoạt Sàn B2B',
      value: kpis.onboardedCount.toLocaleString('vi-VN'),
      change: 'Tài khoản đã lên sàn B2B',
      icon: Building2,
      color: 'text-violet-600 bg-violet-50',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Tổng quan hệ thống
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi hiệu suất gửi B2B Cold Outreach và sức khỏe hộp thư vệ tinh theo thời gian thực.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/inbox"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50"
          >
            Mở Master Inbox
            <ArrowUpRight className="h-4 w-4 text-slate-400" />
          </Link>
          <Link
            href="/campaigns"
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
          >
            + Tạo chiến dịch mới
          </Link>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {KPI_CARDS.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.title}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500">{kpi.title}</span>
                <div className={`rounded-xl p-2 ${kpi.color}`}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
              <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                {kpi.value}
              </div>
              <div className="mt-1.5 text-xs font-medium text-slate-500">{kpi.change}</div>
            </div>
          );
        })}
      </div>

      {/* 14-day Chart */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-5">
          <h2 className="text-base font-semibold text-slate-900">
            Thống kê gửi &amp; phản hồi (14 ngày gần nhất)
          </h2>
          <p className="text-xs text-slate-500">
            Phân tách theo nhóm Buyer Quốc tế (Xanh dương) và Supplier Việt Nam (Cam).
          </p>
        </div>

        {dailyMetrics.length === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-200 text-sm text-slate-400">
            Chưa có dữ liệu gửi email trong 14 ngày gần nhất.
          </div>
        ) : (
          <div className="h-80 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dailyMetrics} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }} />
                <Bar dataKey="buyer_sent" name="Đã gửi Buyer" fill="#2563eb" radius={[4, 4, 0, 0]} />
                <Bar dataKey="supplier_sent" name="Đã gửi Supplier" fill="#f97316" radius={[4, 4, 0, 0]} />
                <Bar dataKey="buyer_replied" name="Buyer phản hồi" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="supplier_replied" name="Supplier phản hồi" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Infrastructure Health Alerts */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Cảnh báo sức khỏe hạ tầng gửi mail
            </h2>
            <p className="text-xs text-slate-500">
              Theo dõi hộp thư sắp chạm giới hạn ngày (&ge; 85%) hoặc gặp lỗi kết nối SMTP/IMAP.
            </p>
          </div>
          <Link href="/accounts" className="text-xs font-semibold text-blue-600 hover:underline">
            Quản lý tất cả hộp thư &rarr;
          </Link>
        </div>

        {alertAccounts.length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-4 text-center text-xs text-slate-500">
            Chưa có cảnh báo nào. Tất cả hộp thư đang hoạt động bình thường.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-xs font-semibold text-slate-500">
                  <th className="pb-3 pr-4">Hộp thư</th>
                  <th className="pb-3 pr-4">Trạng thái</th>
                  <th className="pb-3 pr-4">Hạn mức hôm nay</th>
                  <th className="pb-3">Chi tiết cảnh báo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alertAccounts.map((acc) => {
                  const isError = acc.status === 'error';
                  return (
                    <tr key={acc.id} className="hover:bg-slate-50/70">
                      <td className="py-3.5 pr-4">
                        <div className="font-medium text-slate-900">{acc.email}</div>
                        <div className="text-xs text-slate-500">{acc.sender_name}</div>
                      </td>
                      <td className="py-3.5 pr-4">
                        {isError ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Lỗi kết nối
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Sắp đạt giới hạn
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 pr-4 font-medium text-slate-700">
                        {acc.sent_today} / {acc.daily_limit} email
                      </td>
                      <td className="py-3.5 text-xs text-slate-600">
                        {acc.last_error ||
                          'Đã đạt trên 85% hạn mức ngày, hệ thống tự động ưu tiên xoay vòng sang hộp thư khác.'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

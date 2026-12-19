'use client';

import { useEffect, useState } from 'react';
import {
  Plus,
  ShieldCheck,
  AlertCircle,
  X,
  CheckCircle2,
  Loader2,
  Flame,
  RotateCcw,
  PenLine,
  NotebookText,
  Send,
  Trash2,
} from 'lucide-react';
import { EmailProvider, SendingAccount } from '@/lib/types';
import { ProviderHelp } from '@/components/accounts/ProviderHelp';
import { WARMUP_START, WARMUP_STEP_PER_DAY, warmupState } from '@/lib/warmup';

const PROVIDER_LABELS: Record<EmailProvider, string> = {
  google: 'Google Workspace',
  microsoft: 'Microsoft 365',
  smtp_custom: 'SMTP Riêng',
  resend_ses: 'Resend / AWS SES',
};

export default function SendingAccountsPage() {
  const [accounts, setAccounts] = useState<SendingAccount[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);

  // Form state
  const [provider, setProvider] = useState<EmailProvider>('google');
  const [email, setEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [dailyLimit, setDailyLimit] = useState(30);
  const [warmupOn, setWarmupOn] = useState(true);
  const [signature, setSignature] = useState('');
  // Sửa chữ ký của hộp thư đã có
  const [editingSigId, setEditingSigId] = useState<string | null>(null);
  const [sigDraft, setSigDraft] = useState('');
  const [sigSaving, setSigSaving] = useState(false);
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(465);
  const [imapHost, setImapHost] = useState('');
  const [imapPort, setImapPort] = useState(993);
  const [loginUser, setLoginUser] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    smtp: { ok: boolean; error?: string };
    imap: { ok: boolean; error?: string };
  } | null>(null);
  // Gửi test email ngay trong modal cấu hình
  const [testToEmail, setTestToEmail] = useState('');
  const [sendingModalTest, setSendingModalTest] = useState(false);
  const [modalTestSendResult, setModalTestSendResult] = useState<{
    ok: boolean;
    message?: string;
    error?: string;
  } | null>(null);
  // Gửi test email & xóa trên từng thẻ hộp thư đã lưu
  const [testingCardId, setTestingCardId] = useState<string | null>(null);
  const [cardTestTo, setCardTestTo] = useState('');
  const [cardSendingId, setCardSendingId] = useState<string | null>(null);
  const [cardTestResult, setCardTestResult] = useState<
    Record<string, { ok: boolean; message?: string; error?: string }>
  >({});
  const [deletingId, setDeletingId] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/accounts')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.accounts)) setAccounts(data.accounts);
      })
      .catch(console.error);

    fetch('/api/auth/me')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.user?.email) {
          setTestToEmail((prev) => prev || data.user.email);
          setCardTestTo((prev) => prev || data.user.email);
        }
      })
      .catch(() => {});
  }, []);

  const isCustom = provider === 'smtp_custom';

  /** Máy chủ và cổng thực tế sẽ lưu: nhà cung cấp có sẵn dùng cấu hình mặc định, SMTP riêng dùng ô nhập. */
  const serverConfig = () => {
    const preset: Record<Exclude<EmailProvider, 'smtp_custom'>, { smtp: string; imap: string }> = {
      google: { smtp: 'smtp.gmail.com', imap: 'imap.gmail.com' },
      microsoft: { smtp: 'smtp.office365.com', imap: 'outlook.office365.com' },
      resend_ses: { smtp: 'smtp.resend.com', imap: '' },
    };
    if (isCustom) {
      return {
        smtp_host: smtpHost.trim(),
        smtp_port: smtpPort,
        imap_host: imapHost.trim(),
        imap_port: imapPort,
        smtp_user: loginUser.trim() || email.trim(),
      };
    }
    const p = preset[provider as Exclude<EmailProvider, 'smtp_custom'>];
    return {
      smtp_host: p.smtp,
      smtp_port: 587,
      imap_host: p.imap,
      imap_port: 993,
      smtp_user: provider === 'resend_ses' ? 'resend' : email.trim(),
    };
  };

  // App Password của Google hiển thị theo nhóm 4 ký tự có dấu cách, bỏ dấu cách trước khi gửi
  const cleanPassword = () => (provider === 'google' ? smtpPassword.replace(/\s+/g, '') : smtpPassword);

  const resetForm = () => {
    setEmail('');
    setSenderName('');
    setSmtpPassword('');
    setSmtpHost('');
    setImapHost('');
    setLoginUser('');
    setSignature('');
    setFormError(null);
    setTestResult(null);
    setModalTestSendResult(null);
  };

  const handleTest = async () => {
    setFormError(null);
    setTestResult(null);
    if (!email || !smtpPassword) {
      setFormError('Nhập email và mật khẩu trước khi kiểm tra');
      return;
    }
    setTesting(true);
    try {
      const res = await fetch('/api/accounts/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, smtp_password: cleanPassword(), ...serverConfig() }),
      });
      const data = await res.json();
      if (!res.ok) setFormError(data.error || 'Không kiểm tra được');
      else setTestResult(data);
    } catch {
      setFormError('Không kết nối được tới máy chủ');
    } finally {
      setTesting(false);
    }
  };

  const handleModalTestSend = async () => {
    setFormError(null);
    setModalTestSendResult(null);
    if (!email || !smtpPassword) {
      setFormError('Nhập email gửi và mật khẩu trước khi gửi test');
      return;
    }
    const to = testToEmail.trim();
    if (!to) {
      setModalTestSendResult({ ok: false, error: 'Nhập email nhận test trước khi gửi' });
      return;
    }
    setSendingModalTest(true);
    try {
      const res = await fetch('/api/accounts/test-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          sender_name: senderName,
          smtp_password: cleanPassword(),
          signature,
          to_email: to,
          ...serverConfig(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setModalTestSendResult({ ok: false, error: data.error || 'Không gửi được email test' });
      } else {
        setModalTestSendResult({ ok: true, message: `Đã gửi email test tới ${to}` });
      }
    } catch {
      setModalTestSendResult({ ok: false, error: 'Không kết nối được tới máy chủ' });
    } finally {
      setSendingModalTest(false);
    }
  };

  const handleCardTestSend = async (acc: SendingAccount) => {
    const to = cardTestTo.trim();
    if (!to) {
      setCardTestResult((prev) => ({
        ...prev,
        [acc.id]: { ok: false, error: 'Nhập email nhận test trước khi gửi' },
      }));
      return;
    }
    setCardSendingId(acc.id);
    setCardTestResult((prev) => {
      const next = { ...prev };
      delete next[acc.id];
      return next;
    });
    try {
      const res = await fetch('/api/accounts/test-send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_id: acc.id, to_email: to }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setCardTestResult((prev) => ({
          ...prev,
          [acc.id]: { ok: false, error: data.error || 'Không gửi được email test' },
        }));
      } else {
        setCardTestResult((prev) => ({
          ...prev,
          [acc.id]: { ok: true, message: `Đã gửi email test tới ${to}` },
        }));
      }
    } catch {
      setCardTestResult((prev) => ({
        ...prev,
        [acc.id]: { ok: false, error: 'Không kết nối được tới máy chủ' },
      }));
    } finally {
      setCardSendingId(null);
    }
  };

  const deleteAccount = async (acc: SendingAccount) => {
    if (
      !confirm(
        `Xóa hộp thư "${acc.email}"?\nLưu ý: Hộp thư sẽ bị gỡ khỏi các chiến dịch và lịch sử hội thoại liên quan cũng bị xóa.`
      )
    ) {
      return;
    }
    setDeletingId(acc.id);
    try {
      const res = await fetch('/api/accounts?id=' + encodeURIComponent(acc.id), {
        method: 'DELETE',
      });
      if (res.ok) {
        setAccounts((prev) => prev.filter((item) => item.id !== acc.id));
      } else {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Không xóa được hộp thư');
      }
    } catch {
      alert('Không kết nối được tới máy chủ');
    } finally {
      setDeletingId(null);
    }
  };

  const toggleStatus = async (id: string) => {
    const target = accounts.find((a) => a.id === id);
    if (!target) return;
    const nextStatus = target.status === 'active' ? 'paused' : 'active';
    setAccounts((prev) =>
      prev.map((acc) => (acc.id === id ? { ...acc, status: nextStatus } : acc))
    );
    await patchAccount(id, { status: nextStatus });
  };

  const patchAccount = async (id: string, body: Record<string, unknown>) => {
    const res = await fetch('/api/accounts', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, ...body }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.account) {
      setAccounts((prev) => prev.map((acc) => (acc.id === id ? { ...acc, ...data.account } : acc)));
    }
  };

  const saveSignature = async (id: string) => {
    setSigSaving(true);
    await patchAccount(id, { signature: sigDraft });
    setSigSaving(false);
    setEditingSigId(null);
  };

  const toggleWarmup = (acc: SendingAccount) => patchAccount(acc.id, { warmup_enabled: !acc.warmup_enabled });

  const restartWarmup = (acc: SendingAccount) => {
    if (!confirm(`Bắt đầu làm nóng lại ${acc.email}? Hạn mức hôm nay sẽ về ${WARMUP_START} email.`)) return;
    patchAccount(acc.id, { restart_warmup: true });
  };

  const handleAddAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !senderName) return;
    setFormError(null);
    setSaving(true);
    try {
      const res = await fetch('/api/accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          sender_name: senderName,
          provider,
          account_type: provider === 'resend_ses' ? 'transactional_main' : 'outreach_satellite',
          ...serverConfig(),
          smtp_password: cleanPassword(),
          daily_limit: dailyLimit,
          warmup_enabled: warmupOn,
          signature,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.account) {
        setFormError(data.error || 'Không lưu được hộp thư');
        return;
      }
      setAccounts((prev) => [data.account, ...prev]);
      setShowModal(false);
      resetForm();
    } catch {
      setFormError('Không kết nối được tới máy chủ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Quản lý Hộp thư Gửi (Sending Accounts)
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Cấu hình hộp thư vệ tinh xoay vòng (giới hạn 30 mail/ngày) để bảo vệ uy tín domain chính vexim.vn.
          </p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Thêm hộp thư mới
        </button>
      </div>

      {/* Accounts Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {accounts.map((acc) => {
          const warm = warmupState(acc.daily_limit, acc.warmup_enabled, acc.warmup_started_at);
          const todayLimit = acc.today_limit ?? warm.todayLimit;
          const pct = todayLimit > 0 ? Math.min(100, Math.round((acc.sent_today / todayLimit) * 100)) : 100;
          const isError = acc.status === 'error';
          const isActive = acc.status === 'active';

          return (
            <div
              key={acc.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-slate-900">{acc.email}</span>
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                        {PROVIDER_LABELS[acc.provider]}
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">{acc.sender_name}</div>
                  </div>

                  {/* Toggle */}
                  <button
                    onClick={() => toggleStatus(acc.id)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      isActive ? 'bg-emerald-500' : 'bg-slate-300'
                    }`}
                    aria-label="Bật/tắt hộp thư"
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                        isActive ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {/* Progress Bar */}
                <div className="mt-4">
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-600">Đã gửi hôm nay</span>
                    <span className="font-bold text-slate-900">
                      {acc.sent_today} / {todayLimit} email
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isError
                          ? 'bg-rose-500'
                          : pct >= 85
                            ? 'bg-amber-500'
                            : 'bg-blue-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                {acc.account_type !== 'transactional_main' && (
                  <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <label className="flex cursor-pointer items-center gap-2 font-medium text-slate-700">
                        <input
                          type="checkbox"
                          checked={acc.warmup_enabled}
                          onChange={() => toggleWarmup(acc)}
                          className="h-3.5 w-3.5 rounded"
                        />
                        Làm nóng (tăng dần lượng gửi)
                      </label>
                      {acc.warmup_enabled && (
                        <button
                          onClick={() => restartWarmup(acc)}
                          className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
                          title="Bắt đầu lại từ ngày 1"
                        >
                          <RotateCcw className="h-3 w-3" /> Làm lại từ đầu
                        </button>
                      )}
                    </div>
                    {acc.warmup_enabled && warm.warming ? (
                      <div className="mt-1.5 flex items-center gap-1.5 text-orange-700">
                        <Flame className="h-3.5 w-3.5 shrink-0" />
                        Ngày {warm.day}: hôm nay gửi tối đa {todayLimit} email, còn khoảng {warm.daysLeft} ngày nữa
                        đạt {acc.daily_limit} email/ngày.
                      </div>
                    ) : (
                      <div className="mt-1.5 text-slate-500">
                        {acc.warmup_enabled
                          ? `Đã làm nóng xong, gửi đủ ${acc.daily_limit} email/ngày.`
                          : `Gửi ngay ${acc.daily_limit} email/ngày. Chỉ nên tắt với hộp thư đã gửi đều đặn từ lâu.`}
                      </div>
                    )}
                  </div>
                )}

                <div className="mt-3 rounded-xl border border-slate-200 px-3 py-2.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-700">Chữ ký cuối email</span>
                    {editingSigId !== acc.id && (
                      <button
                        onClick={() => {
                          setEditingSigId(acc.id);
                          setSigDraft(acc.signature || '');
                        }}
                        className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
                      >
                        <PenLine className="h-3 w-3" /> {acc.signature ? 'Sửa' : 'Thêm chữ ký'}
                      </button>
                    )}
                  </div>
                  {editingSigId === acc.id ? (
                    <div className="mt-2 space-y-2">
                      <textarea
                        rows={3}
                        value={sigDraft}
                        onChange={(e) => setSigDraft(e.target.value)}
                        placeholder={'Hung Nguyen\nSourcing Manager | Vexim Global\n+84 912 345 678 | veximtrade.com'}
                        className="w-full rounded-lg border border-slate-200 p-2 text-xs focus:border-blue-500 focus:outline-none"
                        autoFocus
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => setEditingSigId(null)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-600"
                        >
                          Hủy
                        </button>
                        <button
                          onClick={() => saveSignature(acc.id)}
                          disabled={sigSaving}
                          className="rounded-lg bg-blue-600 px-2.5 py-1 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                        >
                          Lưu chữ ký
                        </button>
                      </div>
                    </div>
                  ) : acc.signature ? (
                    <div className="mt-1.5 whitespace-pre-line text-slate-600">{acc.signature}</div>
                  ) : (
                    <div className="mt-1.5 text-amber-700">
                      Chưa có chữ ký. Nên thêm họ tên, chức danh, số điện thoại và website để buyer tin
                      email do người thật gửi.
                    </div>
                  )}
                </div>
                {/* Gửi test email trên hộp thư đã lưu */}
                {testingCardId === acc.id && (
                  <div className="mt-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3 text-xs">
                    <div className="mb-1.5 font-semibold text-slate-700">
                      Gửi 1 email kiểm tra từ {acc.email}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="email"
                        value={cardTestTo}
                        onChange={(e) => setCardTestTo(e.target.value)}
                        placeholder="Nhập email nhận test..."
                        className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={cardSendingId === acc.id}
                        onClick={() => handleCardTestSend(acc)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                      >
                        {cardSendingId === acc.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Send className="h-3.5 w-3.5" />
                        )}
                        Gửi
                      </button>
                      <button
                        type="button"
                        onClick={() => setTestingCardId(null)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-600 hover:bg-slate-50"
                      >
                        Đóng
                      </button>
                    </div>
                    {cardTestResult[acc.id] && (
                      <div
                        className={`mt-2 flex items-start gap-1.5 ${
                          cardTestResult[acc.id].ok ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {cardTestResult[acc.id].ok ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>
                          {cardTestResult[acc.id].ok
                            ? cardTestResult[acc.id].message
                            : cardTestResult[acc.id].error}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
                <div className="flex items-center gap-2">
                  {isError ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-rose-600">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Lỗi kết nối
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Điểm sức khỏe: {acc.health_score}/100
                    </span>
                  )}
                  <span className="text-slate-300">·</span>
                  <span className="text-slate-400">
                    {acc.account_type === 'transactional_main' ? 'Transactional' : 'Vệ tinh Outreach'}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setTestingCardId((cur) => (cur === acc.id ? null : acc.id))
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <Send className="h-3 w-3" />
                    Gửi test email
                  </button>
                  <button
                    type="button"
                    disabled={deletingId === acc.id}
                    onClick={() => deleteAccount(acc)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    {deletingId === acc.id ? 'Đang xóa...' : 'Xóa'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Account Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">Thêm hộp thư gửi mới</h2>
              <button
                onClick={() => {
                  setShowModal(false);
                  resetForm();
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleAddAccount} className="mt-4 max-h-[80vh] space-y-4 overflow-y-auto pr-1">
              {formError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                  {formError}
                </div>
              )}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    Nhà cung cấp (Cấu hình nhanh)
                  </label>
                  <a
                    href="/huong-dan#hop-thu-gui"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
                  >
                    <NotebookText className="h-3.5 w-3.5" />
                    Xem hướng dẫn cấu hình
                  </a>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2">
                  {(
                    [
                      ['google', 'Google Workspace'],
                      ['microsoft', 'Microsoft 365'],
                      ['resend_ses', 'Resend / SES'],
                      ['smtp_custom', 'SMTP Riêng'],
                    ] as [EmailProvider, string][]
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => {
                        setProvider(val);
                        setTestResult(null);
                      }}
                      className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                        provider === val
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <ProviderHelp provider={provider} />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Địa chỉ Email gửi
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vd: sales@vexim-trade.com"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  Tên hiển thị (Sender Name)
                </label>
                <input
                  type="text"
                  required
                  value={senderName}
                  onChange={(e) => setSenderName(e.target.value)}
                  placeholder="vd: Lan Nguyễn - Vexim Global"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
              </div>

              {isCustom && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-3">
                  <p className="text-[11px] text-slate-500">
                    Lấy thông tin máy chủ trong email bàn giao hoặc trang quản trị của nhà cung cấp email (Tenten, Mắt Bão,
                    PA Việt Nam, Zoho...).
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSmtpHost('smtp.zoho.com');
                        setSmtpPort(465);
                        setImapHost('imap.zoho.com');
                        setImapPort(993);
                        setTestResult(null);
                      }}
                      className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-100"
                    >
                      Điền nhanh máy chủ Zoho
                    </button>
                    <span className="text-[11px] text-slate-400">
                      smtp.zoho.com:465 · imap.zoho.com:993
                    </span>
                  </div>
                  {(/(^|\.)zoho\.[a-z.]+$/i.test(smtpHost.trim()) || /(^|\.)zoho\.[a-z.]+$/i.test(imapHost.trim())) && (
                    <div className="rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] leading-relaxed text-amber-800">
                      <b>Lưu ý Zoho:</b> gói Zoho miễn phí (Forever Free) không hỗ trợ IMAP — gửi thư (SMTP)
                      vẫn được, nhưng hệ thống không nhận được thư trả lời. Cần nâng cấp lên Zoho Mail Lite
                      (~$1/user/tháng), rồi vào Zoho Settings → Mail Accounts → IMAP Access để bật. Nếu tài
                      khoản bật xác minh 2 bước, dùng Application-Specific Password thay vì mật khẩu thường.
                    </div>
                  )}
                  <div className="grid grid-cols-[1fr_6.5rem] gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Máy chủ gửi (SMTP)</label>
                      <input
                        required
                        value={smtpHost}
                        onChange={(e) => setSmtpHost(e.target.value)}
                        placeholder="vd: mail.tenmien.com"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Cổng</label>
                      <select
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-sm focus:border-blue-500 focus:outline-none"
                      >
                        <option value={465}>465 (SSL)</option>
                        <option value={587}>587 (TLS)</option>
                        <option value={25}>25</option>
                        <option value={2525}>2525</option>
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-[1fr_6.5rem] gap-2">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Máy chủ nhận (IMAP)</label>
                      <input
                        value={imapHost}
                        onChange={(e) => setImapHost(e.target.value)}
                        placeholder="vd: mail.tenmien.com"
                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700">Cổng</label>
                      <select
                        value={imapPort}
                        onChange={(e) => setImapPort(Number(e.target.value))}
                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-sm focus:border-blue-500 focus:outline-none"
                      >
                        <option value={993}>993 (SSL)</option>
                        <option value={143}>143</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Tên đăng nhập</label>
                    <input
                      value={loginUser}
                      onChange={(e) => setLoginUser(e.target.value)}
                      placeholder="Để trống nếu giống địa chỉ email"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {isCustom ? 'Mật khẩu hộp thư' : provider === 'resend_ses' ? 'API key Resend' : 'App Password'}
                  </label>
                  <input
                    type="password"
                    value={smtpPassword}
                    onChange={(e) => setSmtpPassword(e.target.value)}
                    placeholder={provider === 'google' ? 'Mật khẩu ứng dụng 16 ký tự' : 'Được mã hóa khi lưu'}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Giới hạn gửi / ngày
                  </label>
                  <input
                    type="number"
                    min={5}
                    max={5000}
                    value={dailyLimit}
                    onChange={(e) => setDailyLimit(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Chữ ký cuối email (không bắt buộc)
                </label>
                <textarea
                  rows={3}
                  value={signature}
                  onChange={(e) => setSignature(e.target.value)}
                  placeholder={'Hung Nguyen\nSourcing Manager | Vexim Global\n+84 912 345 678 | veximtrade.com'}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  Tự gắn vào cuối email chiến dịch và thư trả lời. Dòng đầu là họ tên, in đậm trong email có nút bấm.
                </p>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 p-3 text-xs">
                <input
                  type="checkbox"
                  checked={warmupOn}
                  onChange={(e) => setWarmupOn(e.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded"
                />
                <span>
                  <span className="font-semibold text-slate-800">Làm nóng hộp thư mới</span>
                  <span className="mt-0.5 block text-slate-500">
                    Ngày đầu gửi {WARMUP_START} email, mỗi ngày tăng thêm {WARMUP_STEP_PER_DAY} cho tới giới hạn ở
                    trên. Bỏ chọn nếu hộp thư đã gửi đều đặn từ lâu.
                  </span>
                </span>
              </label>

              {testResult && (
                <div className="space-y-1.5 rounded-xl border border-slate-200 p-3 text-xs">
                  {(
                    [
                      ['Gửi thư (SMTP)', testResult.smtp],
                      ['Nhận thư trả lời (IMAP)', testResult.imap],
                    ] as const
                  ).map(([label, r]) => (
                    <div key={label} className="flex items-start gap-2">
                      {r.ok ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      ) : (
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                      )}
                      <span className={r.ok ? 'text-emerald-700' : 'text-rose-700'}>
                        <b>{label}:</b> {r.ok ? 'kết nối được' : r.error}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs">
                <label className="block font-semibold text-slate-700">
                  Gửi test email trước khi lưu (không lưu vào danh bạ)
                </label>
                <div className="mt-1.5 flex gap-2">
                  <input
                    type="email"
                    value={testToEmail}
                    onChange={(e) => setTestToEmail(e.target.value)}
                    placeholder="Nhập email nhận thử (vd: ban@gmail.com)"
                    className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleModalTestSend}
                    disabled={sendingModalTest}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-60"
                  >
                    {sendingModalTest ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Send className="h-3.5 w-3.5" />
                    )}
                    Gửi test email
                  </button>
                </div>
                {modalTestSendResult && (
                  <div
                    className={`mt-2 flex items-start gap-1.5 ${
                      modalTestSendResult.ok ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {modalTestSendResult.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    )}
                    <span>
                      {modalTestSendResult.ok
                        ? modalTestSendResult.message
                        : modalTestSendResult.error}
                    </span>
                  </div>
                )}
              </div>

              <div className="sticky bottom-0 flex justify-end gap-2 border-t border-slate-100 bg-white pt-3 pb-1">
                <button
                  type="button"
                  onClick={handleTest}
                  disabled={testing}
                  className="mr-auto inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  {testing && <Loader2 className="h-4 w-4 animate-spin" />}
                  Kiểm tra kết nối
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowModal(false);
                    resetForm();
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  Lưu hộp thư
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

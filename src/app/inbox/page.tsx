'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Send,
  Sparkles,
  Building2,
  Package,
  Globe,
  FileText,
  CheckCircle2,
  Loader2,
  Mail,
} from 'lucide-react';
import { EmailThread } from '@/lib/types';
import { createSupabaseBrowserClient, isSupabaseConfigured } from '@/lib/supabase/client';

type InboxFilter = 'all' | 'unread' | 'buyer_us' | 'supplier_vn' | 'interested';

const FILTER_TABS: { id: InboxFilter; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'unread', label: 'Chưa đọc' },
  { id: 'buyer_us', label: 'Buyer Mỹ' },
  { id: 'supplier_vn', label: 'Supplier VN' },
  { id: 'interested', label: 'Quan tâm' },
];

export default function MasterInboxPage() {
  const [threads, setThreads] = useState<EmailThread[]>([]);
  const [activeFilter, setActiveFilter] = useState<InboxFilter>('all');
  const [selectedId, setSelectedId] = useState<string>('');
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [generatingInvite, setGeneratingInvite] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/inbox')
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data.threads)) {
          setThreads(data.threads);
          if (data.threads[0]?.id) setSelectedId(data.threads[0].id);
        }
      })
      .catch(console.error);
  }, []);

  // Supabase Realtime subscription for incoming IMAP replies
  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    const channel = supabase
      .channel('master-inbox-realtime')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'email_messages' },
        (payload) => {
          const newMsg = payload.new as {
            id: string;
            thread_id: string;
            direction: 'inbound' | 'outbound';
            body_text: string;
            sent_at: string;
            status: 'queued' | 'sent' | 'failed' | 'bounced';
          };
          setThreads((prev) =>
            prev.map((t) =>
              t.id === newMsg.thread_id
                ? {
                    ...t,
                    is_read: newMsg.direction === 'outbound',
                    last_message_at: newMsg.sent_at,
                    messages: [...(t.messages || []), newMsg],
                  }
                : t
            )
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const filteredThreads = useMemo(() => {
    return threads.filter((t) => {
      if (activeFilter === 'unread') return !t.is_read;
      if (activeFilter === 'buyer_us') return t.lead?.role_type === 'buyer';
      if (activeFilter === 'supplier_vn') return t.lead?.role_type === 'supplier';
      if (activeFilter === 'interested')
        return t.sentiment === 'positive' || t.lead?.status === 'interested';
      return true;
    });
  }, [threads, activeFilter]);

  const selectedThread = useMemo(
    () => threads.find((t) => t.id === selectedId) || filteredThreads[0] || null,
    [threads, selectedId, filteredThreads]
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleSelectThread = (thread: EmailThread) => {
    setSelectedId(thread.id);
    if (!thread.is_read) {
      setThreads((prev) =>
        prev.map((t) => (t.id === thread.id ? { ...t, is_read: true } : t))
      );
    }
  };

  const handleSendReply = async () => {
    if (!replyText.trim() || !selectedThread) return;
    setSendingReply(true);
    try {
      const res = await fetch('/api/inbox/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          threadId: selectedThread.id,
          sendingAccountId: selectedThread.sending_account_id,
          toEmail: selectedThread.lead?.email,
          subject: selectedThread.subject,
          bodyText: replyText,
        }),
      });
      if (!res.ok) throw new Error('Gửi phản hồi thất bại');

      const newMessage = {
        id: `msg-${Date.now()}`,
        thread_id: selectedThread.id,
        direction: 'outbound' as const,
        body_text: replyText,
        sent_at: new Date().toISOString(),
        status: 'sent' as const,
      };

      setThreads((prev) =>
        prev.map((t) =>
          t.id === selectedThread.id
            ? {
                ...t,
                last_message_at: newMessage.sent_at,
                messages: [...(t.messages || []), newMessage],
              }
            : t
        )
      );
      setReplyText('');
      showToast('Đã gửi phản hồi từ hộp thư vệ tinh thành công!');
    } catch {
      showToast('Có lỗi xảy ra khi gửi email phản hồi.');
    } finally {
      setSendingReply(false);
    }
  };

  const handleGenerateMagicLink = async () => {
    if (!selectedThread?.lead) return;
    setGeneratingInvite(true);
    try {
      const res = await fetch('/api/invites/magic-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadId: selectedThread.lead.id,
          email: selectedThread.lead.email,
          companyName: selectedThread.lead.company_name,
          roleType: selectedThread.lead.role_type,
        }),
      });
      const data = await res.json();
      if (data.suggestedMessage) {
        setReplyText(data.suggestedMessage);
        showToast('Đã tạo Magic Link Sàn B2B và chèn mẫu câu mời vào khung chat!');
      }
    } catch {
      showToast('Không thể tạo Magic Link mời Sàn B2B.');
    } finally {
      setGeneratingInvite(false);
    }
  };

  return (
    <div className="space-y-4">
      {toastMsg && (
        <div className="fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toastMsg}
        </div>
      )}

      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Hộp thư tập trung (Master Inbox)
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Gom toàn bộ phản hồi từ các hộp thư vệ tinh về một nơi duy nhất. Trả lời trực tiếp bằng đúng email đã gửi.
        </p>
      </div>

      {/* 3-Column Master Inbox */}
      <div className="grid h-[calc(100vh-11.5rem)] min-h-[600px] grid-cols-1 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:grid-cols-12">
        {/* Cột trái: Danh sách hội thoại */}
        <div className="flex flex-col border-b border-slate-200 lg:col-span-4 lg:border-r lg:border-b-0">
          <div className="flex gap-1.5 overflow-x-auto border-b border-slate-100 p-3">
            {FILTER_TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveFilter(tab.id)}
                className={`shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  activeFilter === tab.id
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {filteredThreads.map((thread) => {
              const lastMsg = thread.messages?.[thread.messages.length - 1];
              const isSelected = selectedThread?.id === thread.id;
              const isBuyer = thread.lead?.role_type === 'buyer';

              return (
                <button
                  key={thread.id}
                  onClick={() => handleSelectThread(thread)}
                  className={`w-full p-4 text-left transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {!thread.is_read && (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-blue-600" />
                      )}
                      <span className="text-sm font-semibold text-slate-900">
                        {thread.lead?.first_name} {thread.lead?.last_name}
                      </span>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        isBuyer
                          ? 'bg-blue-100 text-blue-700'
                          : 'bg-orange-100 text-orange-700'
                      }`}
                    >
                      {isBuyer ? 'Buyer Mỹ' : 'Supplier VN'}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs font-medium text-slate-600">
                    {thread.lead?.company_name}
                  </div>
                  <p className="mt-1.5 line-clamp-2 text-xs text-slate-500">
                    {lastMsg?.body_text || thread.subject}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Cột giữa: Nội dung trao đổi */}
        <div className="flex flex-col border-b border-slate-200 lg:col-span-5 lg:border-r lg:border-b-0">
          {selectedThread ? (
            <>
              <div className="border-b border-slate-100 px-5 py-3.5">
                <h2 className="line-clamp-1 text-sm font-semibold text-slate-900">
                  {selectedThread.subject}
                </h2>
                <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
                  <Mail className="h-3.5 w-3.5" />
                  <span>
                    Gửi từ hộp thư:{' '}
                    <strong className="text-slate-700">
                      {selectedThread.sending_account?.email}
                    </strong>
                  </span>
                </div>
              </div>

              <div className="flex-1 space-y-4 overflow-y-auto bg-slate-50/50 p-5">
                {(selectedThread.messages || []).map((msg) => {
                  const isOutbound = msg.direction === 'outbound';
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isOutbound ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm whitespace-pre-line shadow-xs ${
                          isOutbound
                            ? 'bg-blue-600 text-white'
                            : 'border border-slate-200 bg-white text-slate-800'
                        }`}
                      >
                        {msg.body_text}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="border-t border-slate-200 bg-white p-4">
                <textarea
                  rows={3}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Nhập nội dung trả lời khách hàng (sẽ tự động gửi từ đúng hộp thư vệ tinh ban đầu)..."
                  className="w-full resize-none rounded-xl border border-slate-200 p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                />
                <div className="mt-2.5 flex items-center justify-between">
                  <span className="text-xs text-slate-400">
                    Reply qua: {selectedThread.sending_account?.email}
                  </span>
                  <button
                    onClick={handleSendReply}
                    disabled={sendingReply || !replyText.trim()}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {sendingReply ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    Gửi phản hồi
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
              Chọn một hội thoại để xem chi tiết
            </div>
          )}
        </div>

        {/* Cột phải: Hồ sơ khách hàng & Thao tác nhanh */}
        <div className="flex flex-col justify-between bg-slate-50/40 p-5 lg:col-span-3">
          {selectedThread?.lead ? (
            <div className="space-y-5">
              <div>
                <h3 className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
                  Hồ sơ khách hàng
                </h3>
                <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700">
                      {selectedThread.lead.first_name[0]}
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {selectedThread.lead.first_name} {selectedThread.lead.last_name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {selectedThread.lead.email}
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5 text-xs">
                    <div className="flex items-center gap-2 text-slate-700">
                      <Building2 className="h-4 w-4 shrink-0 text-slate-400" />
                      <span className="font-medium">{selectedThread.lead.company_name}</span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-700">
                      <Package className="h-4 w-4 shrink-0 text-slate-400" />
                      <span>
                        Mã HS: <strong>{selectedThread.lead.hs_code}</strong> ·{' '}
                        {selectedThread.lead.product_category}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-slate-700">
                      <Globe className="h-4 w-4 shrink-0 text-slate-400" />
                      <span>Quốc gia: {selectedThread.lead.country}</span>
                    </div>
                    <div className="flex items-start gap-2 text-slate-600">
                      <FileText className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                      <span>{selectedThread.lead.customs_note}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <button
                  onClick={handleGenerateMagicLink}
                  disabled={generatingInvite}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-60"
                >
                  {generatingInvite ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Tạo tài khoản &amp; Gửi link mời Sàn B2B
                </button>
                <p className="mt-2 text-center text-[11px] text-slate-500">
                  Tự động sinh Magic Link kích hoạt và chèn sẵn mẫu câu mời vào khung chat.
                </p>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

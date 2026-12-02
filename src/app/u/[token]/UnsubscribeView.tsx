'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, MailX } from 'lucide-react';

/** Trang hủy nhận email, mở được khi chưa đăng nhập. Song ngữ vì người nhận có cả Buyer nước ngoài. */
export function UnsubscribeView({ token }: { token: string }) {
  const [state, setState] = useState<'idle' | 'loading' | 'done' | 'error'>('idle');

  const confirm = async () => {
    setState('loading');
    try {
      const res = await fetch('/api/unsubscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      setState(res.ok ? 'done' : 'error');
    } catch {
      setState('error');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        {state === 'done' ? (
          <>
            <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-500" />
            <h1 className="mt-4 text-lg font-bold text-slate-900">You have been unsubscribed</h1>
            <p className="mt-2 text-sm text-slate-600">We will not send you any further emails.</p>
            <p className="mt-4 border-t border-slate-100 pt-4 text-sm text-slate-500">
              Bạn đã hủy nhận thành công. Chúng tôi sẽ không gửi thêm email nào.
            </p>
          </>
        ) : (
          <>
            <MailX className="mx-auto h-10 w-10 text-slate-400" />
            <h1 className="mt-4 text-lg font-bold text-slate-900">Unsubscribe from our emails?</h1>
            <p className="mt-2 text-sm text-slate-600">Click the button below to stop receiving emails from us.</p>
            <p className="mt-3 text-sm text-slate-500">
              Bấm nút bên dưới để ngừng nhận email từ chúng tôi.
            </p>
            {state === 'error' && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                This link is invalid or has expired. / Link không hợp lệ.
              </div>
            )}
            <button
              onClick={confirm}
              disabled={state === 'loading' || !token}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {state === 'loading' && <Loader2 className="h-4 w-4 animate-spin" />}
              Unsubscribe / Hủy nhận
            </button>
          </>
        )}
      </div>
    </div>
  );
}

'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2 } from 'lucide-react';

const INPUT =
  'mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';

export default function ChangePasswordPage() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirmNext, setConfirmNext] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setDone(false);
    if (next !== confirmNext) {
      setError('Hai lần nhập mật khẩu mới không khớp');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_password: current, new_password: next }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không đổi được mật khẩu');
        return;
      }
      setDone(true);
      setCurrent('');
      setNext('');
      setConfirmNext('');
    } catch {
      setError('Không kết nối được tới máy chủ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-md space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Đổi mật khẩu</h1>
        <p className="mt-1 text-sm text-slate-500">Mật khẩu mới cần tối thiểu 8 ký tự.</p>
      </div>
      <form onSubmit={submit} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6">
        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}
        {done && (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
            <CheckCircle2 className="h-4 w-4" /> Đã đổi mật khẩu
          </div>
        )}
        <div>
          <label className="block text-xs font-semibold text-slate-700">Mật khẩu hiện tại</label>
          <input type="password" required value={current} onChange={(e) => setCurrent(e.target.value)} className={INPUT} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700">Mật khẩu mới</label>
          <input type="password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} className={INPUT} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700">Nhập lại mật khẩu mới</label>
          <input
            type="password"
            required
            minLength={8}
            value={confirmNext}
            onChange={(e) => setConfirmNext(e.target.value)}
            className={INPUT}
          />
        </div>
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Lưu mật khẩu
        </button>
      </form>
    </div>
  );
}

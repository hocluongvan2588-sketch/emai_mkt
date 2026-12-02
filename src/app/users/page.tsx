'use client';

import { useEffect, useState } from 'react';
import { KeyRound, Loader2, Plus, ShieldCheck, Trash2, UserCog, X } from 'lucide-react';

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  role: 'admin' | 'operator';
  created_at: string;
}

const INPUT =
  'mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const LABEL = 'block text-xs font-semibold text-slate-700';

function randomPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const arr = new Uint32Array(12);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

export default function UsersPage() {
  const [users, setUsers] = useState<UserRow[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/users')
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setError(data.error || 'Không tải được danh sách');
          return;
        }
        setUsers(data.users);
        setMe(data.me);
      })
      .catch(() => setError('Không kết nối được tới máy chủ'))
      .finally(() => setLoading(false));
  }, []);

  const patch = async (id: string, body: Record<string, unknown>) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...body }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không cập nhật được');
        return false;
      }
      setUsers((list) => list.map((u) => (u.id === id ? data.user : u)));
      return true;
    } finally {
      setBusyId(null);
    }
  };

  const changeRole = (u: UserRow) => patch(u.id, { role: u.role === 'admin' ? 'operator' : 'admin' });

  const resetPassword = async (u: UserRow) => {
    const password = randomPassword();
    if (!confirm(`Đặt lại mật khẩu cho ${u.email}?`)) return;
    if (await patch(u.id, { password })) {
      setNotice(`Mật khẩu mới của ${u.email}: ${password} (gửi riêng cho người dùng, yêu cầu họ đổi sau khi đăng nhập)`);
    }
  };

  const remove = async (u: UserRow) => {
    if (!confirm(`Xóa tài khoản ${u.email}? Người này sẽ không đăng nhập được nữa.`)) return;
    setBusyId(u.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/users?id=${u.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không xóa được');
        return;
      }
      setUsers((list) => list.filter((x) => x.id !== u.id));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Người dùng</h1>
          <p className="mt-1 text-sm text-slate-500">
            Cấp tài khoản cho nhân viên. Admin quản lý hộp thư gửi và người dùng, Vận hành làm chiến dịch và trả lời
            khách.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          Thêm người dùng
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}
      {notice && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <span className="break-all">{notice}</span>
          <button onClick={() => setNotice(null)} aria-label="Đóng" className="shrink-0 text-emerald-600">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Đang tải...
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {users.map((u) => (
              <div key={u.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-semibold text-slate-900">{u.full_name}</span>
                    {u.id === me && <span className="text-xs text-slate-400">(bạn)</span>}
                  </div>
                  <div className="truncate text-xs text-slate-500">{u.email}</div>
                </div>
                <span
                  className={`inline-flex w-fit items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                    u.role === 'admin' ? 'bg-blue-100 text-blue-700' : 'bg-emerald-100 text-emerald-700'
                  }`}
                >
                  {u.role === 'admin' ? <ShieldCheck className="h-3.5 w-3.5" /> : <UserCog className="h-3.5 w-3.5" />}
                  {u.role === 'admin' ? 'Admin' : 'Vận hành'}
                </span>
                <div className="flex flex-wrap gap-2">
                  <button
                    disabled={busyId === u.id}
                    onClick={() => changeRole(u)}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    {u.role === 'admin' ? 'Chuyển thành Vận hành' : 'Cấp quyền Admin'}
                  </button>
                  <button
                    disabled={busyId === u.id}
                    onClick={() => resetPassword(u)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <KeyRound className="h-3.5 w-3.5" /> Đặt lại mật khẩu
                  </button>
                  {u.id !== me && (
                    <button
                      disabled={busyId === u.id}
                      onClick={() => remove(u)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Xóa
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showCreate && (
        <CreateUserModal
          onClose={() => setShowCreate(false)}
          onCreated={(u, password) => {
            setUsers((list) => [...list, u]);
            setShowCreate(false);
            setNotice(`Đã tạo tài khoản ${u.email}. Mật khẩu tạm: ${password} (gửi riêng cho người dùng)`);
          }}
        />
      )}
    </div>
  );
}

function CreateUserModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (u: UserRow, password: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'admin' | 'operator'>('operator');
  const [password, setPassword] = useState(randomPassword);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, full_name: fullName, role, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không tạo được tài khoản');
        return;
      }
      onCreated(data.user, password);
    } catch {
      setError('Không kết nối được tới máy chủ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">Thêm người dùng</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Đóng">
            <X className="h-5 w-5" />
          </button>
        </div>
        <form onSubmit={submit} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          <div>
            <label className={LABEL}>Họ và tên</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} className={INPUT} />
          </div>
          <div>
            <label className={LABEL}>Email đăng nhập</label>
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT} />
          </div>
          <div>
            <label className={LABEL}>Mật khẩu tạm</label>
            <div className="flex gap-2">
              <input
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${INPUT} font-mono`}
              />
              <button
                type="button"
                onClick={() => setPassword(randomPassword())}
                className="mt-1 shrink-0 rounded-xl border border-slate-200 px-3 text-xs font-medium text-slate-600 hover:bg-slate-50"
              >
                Tạo mới
              </button>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">Người dùng nên đổi mật khẩu sau lần đăng nhập đầu.</p>
          </div>
          <div>
            <span className={LABEL}>Vai trò</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              {(['operator', 'admin'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRole(r)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs ${
                    role === r ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <div className="font-bold">{r === 'admin' ? 'Admin' : 'Vận hành'}</div>
                  <div className="text-[10px] opacity-80">
                    {r === 'admin' ? 'Toàn quyền, kể cả hộp thư gửi' : 'Chiến dịch, danh bạ, hộp thư'}
                  </div>
                </button>
              ))}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Tạo tài khoản
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

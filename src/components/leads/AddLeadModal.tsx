'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, X } from 'lucide-react';
import type { Lead, LeadRoleType } from '@/lib/types';
import { isValidEmail } from '@/lib/lead-import';

const INPUT =
  'mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none';
const LABEL = 'block text-xs font-semibold text-slate-700';

export function AddLeadModal({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (lead: Lead) => void;
}) {
  const [role, setRole] = useState<LeadRoleType>('buyer');
  const [form, setForm] = useState({
    email: '',
    first_name: '',
    last_name: '',
    company_name: '',
    country: '',
    hs_code: '',
    product_category: '',
    customs_note: '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!isValidEmail(form.email.trim())) {
      setError('Địa chỉ email không hợp lệ');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, role_type: role }),
      });
      const data = await res.json();
      if (!res.ok || !data.lead) {
        setError(data.error || 'Không lưu được khách hàng');
        return;
      }
      onCreated(data.lead);
    } catch {
      setError('Không kết nối được tới máy chủ');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-base font-bold text-slate-900">Thêm khách hàng</h2>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Đóng">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <div>
            <span className={LABEL}>Vai trò</span>
            <div className="mt-1.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setRole('buyer')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  role === 'buyer' ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-600'
                }`}
              >
                Buyer Quốc tế
              </button>
              <button
                type="button"
                onClick={() => setRole('supplier')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                  role === 'supplier'
                    ? 'border-orange-500 bg-orange-50 text-orange-700'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Supplier Việt Nam
              </button>
            </div>
          </div>

          <div>
            <label className={LABEL}>
              Email <span className="text-rose-500">*</span>
            </label>
            <input type="email" required value={form.email} onChange={set('email')} placeholder="vd: purchasing@company.com" className={INPUT} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={LABEL}>Họ</label>
              <input value={form.last_name} onChange={set('last_name')} className={INPUT} />
            </div>
            <div>
              <label className={LABEL}>Tên</label>
              <input value={form.first_name} onChange={set('first_name')} placeholder="Dùng cho biến {{first_name}}" className={INPUT} />
            </div>
          </div>

          <div>
            <label className={LABEL}>Công ty</label>
            <input value={form.company_name} onChange={set('company_name')} className={INPUT} />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className={LABEL}>Quốc gia</label>
              <input
                value={form.country}
                onChange={set('country')}
                placeholder={role === 'supplier' ? 'VN' : 'US'}
                className={INPUT}
              />
            </div>
            <div>
              <label className={LABEL}>Mã HS</label>
              <input value={form.hs_code} onChange={set('hs_code')} placeholder="0801.32" className={INPUT} />
            </div>
            <div>
              <label className={LABEL}>Ngành hàng</label>
              <input value={form.product_category} onChange={set('product_category')} className={INPUT} />
            </div>
          </div>

          <div>
            <label className={LABEL}>Ghi chú hải quan / Năng lực</label>
            <textarea rows={2} value={form.customs_note} onChange={set('customs_note')} className={`${INPUT} resize-none`} />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600">
              Hủy
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
              Lưu khách hàng
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

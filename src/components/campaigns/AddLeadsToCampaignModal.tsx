'use client';

import { useState } from 'react';
import { Loader2, UserPlus, X } from 'lucide-react';
import type { Campaign, Lead } from '@/lib/types';
import { LeadPicker } from './LeadPicker';

export function AddLeadsToCampaignModal({
  campaign,
  leads,
  onClose,
  onAdded,
  onImportClick,
  selected,
  onSelectedChange,
}: {
  campaign: Campaign;
  leads: Lead[];
  onClose: () => void;
  onAdded: (added: number, skipped: number) => void;
  onImportClick: () => void;
  selected: Set<string>;
  onSelectedChange: (next: Set<string>) => void;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch('/api/campaigns/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ campaign_id: campaign.id, lead_ids: Array.from(selected) }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Không thêm được khách hàng');
        return;
      }
      onAdded(data.added || 0, data.skipped || 0);
    } catch {
      setError('Không kết nối được tới máy chủ');
    } finally {
      setSaving(false);
    }
  };

  const role = campaign.target_type === 'supplier' ? 'supplier' : campaign.target_type === 'buyer' ? 'buyer' : 'all';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/40 p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">Thêm khách hàng vào chiến dịch</h2>
            <p className="mt-0.5 text-xs text-slate-500">{campaign.name}</p>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Đóng">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-3 px-6 py-5">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          <LeadPicker
            leads={leads}
            role={role}
            selected={selected}
            onChange={onSelectedChange}
            onImportClick={onImportClick}
          />
          <p className="text-xs text-slate-500">
            Khách đã có trong chiến dịch này sẽ được bỏ qua. Khách mới thêm sẽ nhận email mở đầu ở lượt gửi kế tiếp.
          </p>
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
          <button onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600">
            Hủy
          </button>
          <button
            onClick={handleSave}
            disabled={saving || selected.size === 0}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
            Thêm {selected.size.toLocaleString('vi-VN')} khách hàng
          </button>
        </div>
      </div>
    </div>
  );
}

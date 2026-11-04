'use client';

import React, { useState } from 'react';
import { X, Loader2 } from 'lucide-react';

interface CouponCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export function CouponCreateModal({ isOpen, onClose, onSuccess }: CouponCreateModalProps) {
  const [code, setCode] = useState('');
  const [type, setType] = useState<'PERCENT' | 'AMOUNT'>('PERCENT');
  const [value, setValue] = useState(10);
  const [applies, setApplies] = useState<'FIRST' | 'RECURRING'>('FIRST');
  const [maxRedemptions, setMaxRedemptions] = useState(100);
  const [perCompanyLimit, setPerCompanyLimit] = useState(1);
  const [startsAt, setStartsAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [endsAt, setEndsAt] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!code.trim()) { setErrorMsg('쿠폰 코드를 입력하세요.'); return; }
    if (value <= 0) { setErrorMsg('할인값은 0보다 커야 합니다.'); return; }
    if (type === 'PERCENT' && value > 100) { setErrorMsg('정률 할인은 100%를 초과할 수 없습니다.'); return; }

    setIsSubmitting(true);
    try {
      const token = localStorage.getItem('admin_token') || '';
      const res = await fetch('/api/admin/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          code: code.trim().toUpperCase(),
          type,
          value: Number(value),
          applies,
          max_redemptions: Number(maxRedemptions),
          per_company_limit: Number(perCompanyLimit),
          starts_at: `${startsAt}T00:00:00Z`,
          ends_at: `${endsAt}T23:59:59Z`,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setErrorMsg(data.error || '쿠폰 생성에 실패했습니다.');
        return;
      }
      onSuccess();
      onClose();
    } catch {
      setErrorMsg('서버 통신 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 mb-4">
          <h3 className="font-bold text-lg text-slate-900">새 프로모션 쿠폰 생성</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>
        {errorMsg && <div className="mb-4 p-3 bg-red-50 text-red-600 text-xs rounded-xl font-bold">{errorMsg}</div>}
        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs font-semibold text-slate-700">
          <div>
            <label className="block mb-1">쿠폰 코드</label>
            <input type="text" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="예: SUMMER2026" className="w-full px-3 py-2 border rounded-xl font-mono uppercase focus:ring-2 focus:ring-blue-500" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1">할인 유형</label>
              <select value={type} onChange={(e) => setType(e.target.value as any)} className="w-full px-3 py-2 border rounded-xl">
                <option value="PERCENT">정률 할인 (%)</option>
                <option value="AMOUNT">정액 할인 (원)</option>
              </select>
            </div>
            <div>
              <label className="block mb-1">할인 금액 또는 비율</label>
              <input type="number" value={value} onChange={(e) => setValue(Number(e.target.value))} min={1} className="w-full px-3 py-2 border rounded-xl" required />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1">적용 구분</label>
              <select value={applies} onChange={(e) => setApplies(e.target.value as any)} className="w-full px-3 py-2 border rounded-xl">
                <option value="FIRST">첫 결제 시에만 (FIRST)</option>
                <option value="RECURRING">반복 구독 (RECURRING)</option>
              </select>
            </div>
            <div>
              <label className="block mb-1">회사당 한도 (회)</label>
              <input type="number" value={perCompanyLimit} onChange={(e) => setPerCompanyLimit(Number(e.target.value))} min={1} className="w-full px-3 py-2 border rounded-xl" required />
            </div>
          </div>
          <div>
            <label className="block mb-1">총 발급 수량</label>
            <input type="number" value={maxRedemptions} onChange={(e) => setMaxRedemptions(Number(e.target.value))} min={1} className="w-full px-3 py-2 border rounded-xl" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block mb-1">시작일</label>
              <input type="date" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="w-full px-3 py-2 border rounded-xl" required />
            </div>
            <div>
              <label className="block mb-1">종료일</label>
              <input type="date" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="w-full px-3 py-2 border rounded-xl" required />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <button type="button" onClick={onClose} disabled={isSubmitting} className="px-4 py-2 border rounded-xl text-slate-600 hover:bg-slate-50 font-bold">취소</button>
            <button type="submit" disabled={isSubmitting} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white rounded-xl font-bold flex items-center gap-1.5">
              {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              쿠폰 생성
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

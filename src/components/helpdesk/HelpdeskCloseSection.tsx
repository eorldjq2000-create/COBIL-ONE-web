'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

interface Props {
  rating: number;
  setRating: (r: number) => void;
  costAmount: number;
  setCostAmount: (amt: number) => void;
  costDesc: string;
  setCostDesc: (desc: string) => void;
  onSubmit: () => Promise<void>;
  loading: boolean;
}

export default function HelpdeskCloseSection({
  rating,
  setRating,
  costAmount,
  setCostAmount,
  costDesc,
  setCostDesc,
  onSubmit,
  loading,
}: Props) {
  const { t } = useLanguage();

  return (
    <div className="p-3 bg-blue-50/60 rounded border border-blue-200 space-y-2 text-xs">
      <div className="flex items-center gap-2">
        <span className="font-semibold text-slate-700">{t('처리 만족도')}:</span>
        {[1, 2, 3, 4, 5].map((star) => (
          <button
            key={star}
            type="button"
            onClick={() => setRating(star)}
            className={`text-base ${rating >= star ? 'text-amber-500' : 'text-slate-300'}`}
          >
            ★
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input
          type="text"
          value={costDesc}
          onChange={(e) => setCostDesc(e.target.value)}
          placeholder={t('정산 내용 (선택: 장비대여비 등)')}
          className="text-xs border border-slate-300 rounded p-1.5 bg-white"
        />
        <input
          type="number"
          value={costAmount || ''}
          onChange={(e) => setCostAmount(Number(e.target.value))}
          placeholder={t('정산 금액 (원, 선택)')}
          className="text-xs border border-slate-300 rounded p-1.5 bg-white"
        />
      </div>
      <div className="flex justify-end">
        <button
          onClick={onSubmit}
          disabled={loading}
          className="px-3 py-1 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? t('처리 중...') : t('종결 확정')}
        </button>
      </div>
    </div>
  );
}

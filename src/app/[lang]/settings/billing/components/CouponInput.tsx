'use client';

import React, { useState } from 'react';
import { Tag, Check, X, Loader2 } from 'lucide-react';

export interface AppliedCoupon {
  code: string;
  discountAmount: number;
}

interface CouponInputProps {
  t: (key: string) => string;
  formatCurrency: (value: number) => string;
  appliedCoupon: AppliedCoupon | null;
  onApplyCoupon: (code: string) => Promise<boolean | void>;
  onRemoveCoupon: () => void;
  disabled?: boolean;
}

export function CouponInput({
  t,
  formatCurrency,
  appliedCoupon,
  onApplyCoupon,
  onRemoveCoupon,
  disabled = false,
}: CouponInputProps) {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleApply = async () => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setErrorMsg(t('쿠폰 코드를 입력해 주세요.'));
      return;
    }
    setErrorMsg('');
    setLoading(true);
    try {
      const success = await onApplyCoupon(trimmed);
      if (success === false) {
        setErrorMsg(t('유효하지 않거나 적용할 수 없는 쿠폰입니다.'));
      } else {
        setCode('');
      }
    } catch {
      setErrorMsg(t('쿠폰 확인 중 오류가 발생했습니다.'));
    } finally {
      setLoading(false);
    }
  };

  if (appliedCoupon) {
    return (
      <div className="p-3 bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 rounded-xl mb-4">
        <div className="flex items-center justify-between text-xs font-bold text-indigo-700 dark:text-indigo-300">
          <span className="flex items-center gap-1.5">
            <Check className="w-4 h-4 text-emerald-600" />
            <span>{t('쿠폰 할인 적용')}</span>
            <span className="px-1.5 py-0.5 rounded bg-indigo-100 dark:bg-indigo-900 text-indigo-800 dark:text-indigo-200 font-mono">
              {appliedCoupon.code}
            </span>
          </span>
          <div className="flex items-center gap-2">
            <span className="text-emerald-600 dark:text-emerald-400 font-bold">
              -{formatCurrency(appliedCoupon.discountAmount)}
            </span>
            <button
              type="button"
              onClick={onRemoveCoupon}
              className="text-neutral-400 hover:text-red-500 transition-colors p-1"
              title={t('쿠폰 제거')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mb-4">
      <div className="flex items-center gap-1.5 mb-1.5 text-xs font-bold text-neutral-600 dark:text-neutral-400">
        <Tag className="w-3.5 h-3.5 text-indigo-600" />
        <span>{t('할인 쿠폰')}</span>
      </div>
      <div className="flex gap-2">
        <input
          type="text"
          value={code}
          onChange={(e) => {
            setCode(e.target.value.toUpperCase());
            if (errorMsg) setErrorMsg('');
          }}
          placeholder={t('쿠폰 코드 입력')}
          disabled={disabled || loading}
          className="flex-1 px-3 py-2 text-xs border border-neutral-300 dark:border-neutral-700 rounded-xl bg-white dark:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 uppercase font-mono min-h-11"
        />
        <button
          type="button"
          onClick={handleApply}
          disabled={disabled || loading || !code.trim()}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-neutral-200 dark:disabled:bg-neutral-800 disabled:text-neutral-400 text-white text-xs font-bold rounded-xl transition-all flex items-center gap-1 min-h-11"
        >
          {loading && <Loader2 className="w-3 h-3 animate-spin" />}
          {!loading && t('쿠폰 적용')}
        </button>
      </div>
      {errorMsg && <p className="text-xs text-red-500 mt-1 pl-1 font-medium">{errorMsg}</p>}
    </div>
  );
}

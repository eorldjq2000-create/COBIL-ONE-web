"use client";

import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { priceFor } from '@/lib/qms/retentionExtend.logic';

export interface QmsRetentionExtendBarProps {
  lockedIds: string[];
  onDone: () => void;
}

export function QmsRetentionExtendBar({ lockedIds, onDone }: QmsRetentionExtendBarProps) {
  const { t } = useLanguage();
  const [isSubmitting, setIsSubmitting] = useState(false);

  const n = lockedIds.length;
  if (n === 0) {
    return null;
  }

  const baseCoins = n * 100;
  const coins = priceFor(n);

  const extendLabel = (t('qms.retention.extendButton') || '잠긴 기록 {n}건 12개월 연장').replace('{n}', String(n));
  const discountLabel = baseCoins !== coins ? ` (${baseCoins}코인, 할인 반영 ${coins}코인)` : ` (${coins}코인)`;
  const buttonText = `${extendLabel}${discountLabel}`;

  const handleExtend = async () => {
    const confirmPrompt = (t('qms.retention.confirm') || '{coins}코인이 차감됩니다. 진행할까요?').replace('{coins}', String(coins));
    if (!window.confirm(confirmPrompt)) {
      return;
    }

    setIsSubmitting(true);
    try {
      // v2 파일/보존 API 지원 준비 중
      toast.info(t('보관기간 연장은 v2 파일 연동 후 지원될 예정입니다. (준비 중)'));
      onDone();
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-3 mb-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-lg flex items-center justify-between gap-3">
      <div className="flex items-center gap-2 text-xs text-amber-800 dark:text-amber-200">
        <Lock className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span className="font-medium">{buttonText}</span>
      </div>
      <button
        type="button"
        disabled={isSubmitting}
        onClick={handleExtend}
        className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white rounded text-xs font-bold transition shrink-0 inline-flex items-center gap-1.5 shadow-sm"
      >
        <span>{buttonText}</span>
      </button>
    </div>
  );
}

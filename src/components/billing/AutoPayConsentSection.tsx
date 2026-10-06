'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { kstDateStringAfterDays, kstEndOfDayAfter } from '@/lib/kst';

export interface AutoPayConsentSectionProps {
  value: 'auto' | 'once';
  onChange: (value: 'auto' | 'once') => void;
  autoAgreed: boolean;
  onAutoAgreedChange: (agreed: boolean) => void;
  monthlyAmount: number;
  t?: (key: string) => string;
}

export function AutoPayConsentSection({
  value = 'once',
  onChange,
  autoAgreed,
  onAutoAgreedChange,
  monthlyAmount,
  t: customT,
}: AutoPayConsentSectionProps) {
  const { t: contextT } = useLanguage();
  const t = customT || contextT;

  const nextChargeDate = kstDateStringAfterDays(-1, kstEndOfDayAfter(new Date(), { months: 1 }));
  const formattedAmount = new Intl.NumberFormat('ko-KR').format(monthlyAmount || 0);

  return (
    <div className="pt-2 pb-3 border-b border-red-100 dark:border-red-900/30 space-y-3">
      <div className="flex items-center gap-6 text-sm font-semibold text-neutral-800 dark:text-neutral-200">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="radio"
            name="payMethod"
            value="auto"
            checked={value === 'auto'}
            onChange={() => onChange('auto')}
            className="w-4 h-4 text-blue-600 focus:ring-blue-500"
          />
          <span>{t('매월 자동결제')}</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="radio"
            name="payMethod"
            value="once"
            checked={value === 'once'}
            onChange={() => onChange('once')}
            className="w-4 h-4 text-blue-600 focus:ring-blue-500"
          />
          <span>{t('이번 달만 결제')}</span>
        </label>
      </div>

      {value === 'auto' && (
        <div className="p-3 bg-blue-50/60 dark:bg-blue-950/30 rounded-lg border border-blue-100 dark:border-blue-900/40 space-y-2.5 text-xs text-neutral-700 dark:text-neutral-300 leading-relaxed">
          <div className="space-y-1.5 pl-1">
            <p>
              • {t('결제 주기: 1개월 (다음 결제 예정일: {date})').replace('{date}', nextChargeDate)}
            </p>
            <p>
              • {t('결제 금액: {amount}원 (모듈별 요금·추가 이용자 요금·할인이 반영된 금액)').replace('{amount}', formattedAmount)}
            </p>
            <p>
              • {t('등록한 카드로 매월 자동 결제됩니다.')}
            </p>
            <p>
              • {t('해지: 설정 > 구독에서 언제든 해지할 수 있으며, 해지하면 다음 결제부터 청구되지 않고 이미 결제한 기간은 만료일까지 이용 가능합니다 (환불은 이용약관 제10조).')}
            </p>
          </div>

          <label className="flex items-start gap-2.5 pt-2 border-t border-blue-200/60 dark:border-blue-800/50 cursor-pointer font-medium text-neutral-900 dark:text-neutral-100">
            <input
              type="checkbox"
              className="mt-0.5 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 shrink-0"
              checked={autoAgreed}
              onChange={(e) => onAutoAgreedChange(e.target.checked)}
            />
            <span>{t('위 내용을 확인했고 매월 자동결제에 동의합니다')}</span>
          </label>
        </div>
      )}
    </div>
  );
}

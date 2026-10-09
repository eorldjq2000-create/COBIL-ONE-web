'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

interface FormBadgeProps {
  verified?: boolean;
  className?: string;
}

export default function FormBadge({ verified = false, className = '' }: FormBadgeProps) {
  const { t } = useLanguage();
  const [showDesc, setShowDesc] = useState(false);

  const badgeClass = verified
    ? 'border-emerald-500/30 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/20'
    : 'border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 bg-neutral-100/50 dark:bg-neutral-800/40';

  return (
    <div className={`inline-flex flex-col items-start gap-1 ${className}`}>
      <button
        type="button"
        onClick={() => setShowDesc((prev) => !prev)}
        className={[
          'min-h-[32px] sm:min-h-[28px] px-2.5 py-0.5 rounded-full text-[11px] font-semibold',
          'border transition-colors inline-flex items-center gap-1.5 cursor-pointer',
          badgeClass,
        ].join(' ')}
      >
        <span>{verified ? '✓' : 'ℹ'}</span>
        <span>{verified ? t('공식 서식 확인됨') : t('참고용 — 공식 서식 확인 전')}</span>
      </button>

      {showDesc && (
        <div
          className={[
            'p-2.5 text-[11px] rounded-xl max-w-sm border',
            'bg-neutral-50 dark:bg-neutral-800 border-neutral-200 dark:border-neutral-700',
            'text-neutral-600 dark:text-neutral-300',
          ].join(' ')}
        >
          {verified
            ? t('관계 기관의 공식 전자신고 서식 규격과 일치함을 확인했습니다.')
            : t('2026년도 서식 기준 작성 중이며, 관계 기관 공식 규격 공지에 따라 변경될 수 있습니다.')}
        </div>
      )}
    </div>
  );
}

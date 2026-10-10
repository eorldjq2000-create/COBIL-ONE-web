'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { canAccessInsuranceTab } from '@/app/[lang]/hr/insurances/components/insuranceView.logic';

interface WithholdingEntryProps {
  year: number;
  settlements: Array<{ state: string }>;
  lang: string;
}

export default function WithholdingEntry({ year, settlements, lang }: WithholdingEntryProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();

  if (!canAccessInsuranceTab('ledger', appUser)) {
    return null;
  }

  const total = settlements.length;
  const confirmed = settlements.filter((s) => s.state === 'CONFIRMED').length;

  if (confirmed === 0) {
    return (
      <button
        type="button"
        disabled
        title={t('확정된 연말정산이 없습니다')}
        className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed opacity-60 flex items-center gap-1.5"
      >
        <span>{year} {t('귀속 연말정산 · 확정')} 0/{total}{t('명')}</span>
        <span className="px-2 py-0.5 rounded-lg bg-neutral-200 dark:bg-neutral-700 text-neutral-500 font-semibold text-[11px]">
          [{t('지급명세서 파일 만들기')}]
        </span>
      </button>
    );
  }

  return (
    <Link
      href={`/${lang}/hr/insurances?filing=withholding&year=${year}`}
      className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 shadow-sm transition-colors"
    >
      <span>{year} {t('귀속 연말정산 · 확정')} {confirmed}/{total}{t('명')}</span>
      <span className="px-2 py-0.5 rounded-lg bg-indigo-700/60 font-semibold text-[11px]">
        [{t('지급명세서 파일 만들기')}]
      </span>
    </Link>
  );
}

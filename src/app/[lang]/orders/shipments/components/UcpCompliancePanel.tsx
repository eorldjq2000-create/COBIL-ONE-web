"use client";

import React, { useState } from 'react';
import { Calendar } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useTradeLcInfo } from '@/hooks/useTradeLcInfo';

export function UcpCompliancePanel() {
  const { t } = useLanguage();
  const [presentationDate, setPresentationDate] = useState('2026-07-10');
  const [onboardDate, setOnboardDate] = useState('2026-07-01');
  const [presentationPeriod] = useState(21);
  const [discrepancyCount] = useState(0);
  const [bankHolidays] = useState<string[]>(['2026-07-15']);

  const { bankingDaysPassed, staleRemainingDays } = useTradeLcInfo({
    presentationDate,
    onboardDate,
    presentationPeriod,
    discrepancyNoticesCount: discrepancyCount,
    bankHolidays,
  });

  return (
    <div className="p-4 border border-gray-100 dark:border-neutral-800 rounded-lg space-y-3">
      <h3 className="text-xs font-bold text-gray-850 dark:text-neutral-200 flex items-center gap-1.5">
        <Calendar className="w-4 h-4 text-indigo-600" /> {t('UCP 600 D-Day 및 하자 검사')}
      </h3>
      <div className="grid grid-cols-2 gap-2 text-[10px]">
        <div>
          <span className="text-gray-400">{t('서류 제시일')}</span>
          <input
            type="date"
            className="w-full border p-1 rounded bg-transparent mt-0.5"
            value={presentationDate}
            onChange={(e) => setPresentationDate(e.target.value)}
          />
        </div>
        <div>
          <span className="text-gray-400">{t('B/L 선적일')}</span>
          <input
            type="date"
            className="w-full border p-1 rounded bg-transparent mt-0.5"
            value={onboardDate}
            onChange={(e) => setOnboardDate(e.target.value)}
          />
        </div>
      </div>
      <div className="p-3 bg-neutral-50 dark:bg-neutral-850/50 rounded text-[10px] space-y-1.5">
        <p>{t('• UCP 600 영업일 경과:')}<strong>{bankingDaysPassed}{t('일')}</strong></p>
        <p>{t('• Stale B/L 남은 기한:')}<strong>{staleRemainingDays}{t('일 남음')}</strong></p>
      </div>
    </div>
  );
}

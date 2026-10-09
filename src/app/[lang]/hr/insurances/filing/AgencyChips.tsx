'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { chipsForEvent, type EventMark } from './filingBatch.logic';

interface AgencyChipsProps {
  eventId: string;
  marks: EventMark[];
}

export default function AgencyChips({ eventId, marks }: AgencyChipsProps) {
  const { t } = useLanguage();
  const chips = chipsForEvent(eventId, marks);

  return (
    <div className="flex flex-wrap items-center justify-center gap-1 mt-1.5">
      {chips.map((chip) => {
        const agencyName =
          chip.agency === 'COMWEL'
            ? t('근로복지공단')
            : chip.agency === 'NPS'
            ? t('국민연금')
            : t('건강보험');

        if (chip.state === 'RETURNED') {
          return (
            <span
              key={chip.agency}
              className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800"
            >
              {agencyName} ● {t('반송')}
            </span>
          );
        }

        if (chip.state === 'OPEN') {
          return (
            <span
              key={chip.agency}
              className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800"
            >
              {agencyName} ● {t('진행 중')}
            </span>
          );
        }

        if (chip.state === 'FILED') {
          return (
            <span
              key={chip.agency}
              className="inline-flex items-center text-[10px] font-bold px-1.5 py-0.5 rounded text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800"
            >
              {agencyName} ● {t('신고 완료')}
            </span>
          );
        }

        return (
          <span
            key={chip.agency}
            className="inline-flex items-center text-[10px] font-medium px-1.5 py-0.5 rounded text-neutral-400 dark:text-neutral-500 bg-neutral-100 dark:bg-neutral-800/60 border border-neutral-200/80 dark:border-neutral-700"
          >
            ○ {agencyName}
          </span>
        );
      })}
    </div>
  );
}

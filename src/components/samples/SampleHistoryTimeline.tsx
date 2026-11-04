'use client';

import React from 'react';
import { History, Clock } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { SampleHistoryEntry } from '@/lib/sales/samples/types';

interface SampleHistoryTimelineProps {
  history: SampleHistoryEntry[];
}

export default function SampleHistoryTimeline({ history }: SampleHistoryTimelineProps) {
  const { t } = useLanguage();

  if (!Array.isArray(history) || history.length === 0) {
    return (
      <div className="p-4 text-center text-xs text-neutral-400">
        {t('기록된 이력이 없습니다.')}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-700 dark:text-neutral-300">
        <History className="w-4 h-4 text-neutral-500" />
        <span>{t('변경 이력')}</span>
      </div>

      <div className="border-l-2 border-neutral-200 dark:border-neutral-700 ml-2 pl-4 space-y-3">
        {history.map((entry, idx) => (
          <div key={idx} className="relative text-xs">
            <div className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-blue-500 ring-4 ring-white dark:ring-neutral-900" />
            <div className="flex items-center gap-2 text-neutral-500 dark:text-neutral-400">
              <Clock className="w-3 h-3" />
              <span>{entry.timestamp ? entry.timestamp.slice(0, 16).replace('T', ' ') : '-'}</span>
              <span className="font-medium text-neutral-700 dark:text-neutral-300">{entry.actor_name}</span>
            </div>
            <div className="mt-0.5 text-neutral-800 dark:text-neutral-200">
              <span className="font-semibold text-blue-600 dark:text-blue-400">[{entry.action}]</span>
              {' '}
              {entry.from_status} ➔ {entry.to_status}
              {entry.reason ? ` (${entry.reason})` : ''}
            </div>
            {entry.note && (
              <p className="mt-0.5 text-neutral-600 dark:text-neutral-400 bg-neutral-50 dark:bg-neutral-800/50 p-1.5 rounded">
                {entry.note}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

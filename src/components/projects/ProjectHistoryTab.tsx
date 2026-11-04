'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { ProjectHistoryEntry } from '@/lib/projects/projectTypes';

interface ProjectHistoryTabProps {
  history: ProjectHistoryEntry[];
}

export default function ProjectHistoryTab({ history }: ProjectHistoryTabProps) {
  const { t } = useLanguage();

  const sorted = [...(history || [])].reverse();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="border-b border-neutral-100 dark:border-neutral-800 pb-3">
        <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
          {t('프로젝트 변경 이력')}
        </h3>
        <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
          {t('상태 변경 및 주요 이벤트 불변(추가 전용) 기록')}
        </p>
      </div>

      {sorted.length === 0 ? (
        <div className="p-8 text-center text-xs text-neutral-400">
          {t('기록된 이력이 없습니다.')}
        </div>
      ) : (
        <div className="relative pl-6 space-y-4 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-0.5 before:bg-neutral-200 dark:before:bg-neutral-800">
          {sorted.map((h, idx) => (
            <div key={`${h.timestamp}_${idx}`} className="relative space-y-1">
              <span className="absolute -left-6 top-1 w-2.5 h-2.5 rounded-full bg-neutral-400 dark:bg-neutral-600 ring-4 ring-white dark:ring-neutral-900" />
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-neutral-900 dark:text-white">
                  {h.action}
                </span>
                <span className="text-neutral-400 font-mono">
                  {h.timestamp}
                </span>
              </div>
              {h.from_status && h.to_status && (
                <p className="text-xs text-blue-600 dark:text-blue-400 font-medium">
                  {h.from_status} ➔ {h.to_status}
                </p>
              )}
              {h.note && (
                <p className="text-xs text-neutral-600 dark:text-neutral-400">
                  {h.note}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

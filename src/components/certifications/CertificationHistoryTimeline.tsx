"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { CertificationHistory } from './types';

interface CertificationHistoryTimelineProps {
  history: CertificationHistory[];
  loading: boolean;
}

export function CertificationHistoryTimeline({
  history,
  loading,
}: CertificationHistoryTimelineProps) {
  const { t } = useLanguage();

  return (
    <div>
      <span className="font-bold text-neutral-800 dark:text-neutral-200 block mb-2">
        {t('변경 및 심사 이력')}
      </span>
      {loading ? (
        <p className="text-neutral-400">{t('이력 로딩 중...')}</p>
      ) : history.length === 0 ? (
        <p className="text-neutral-400">{t('기록된 이력이 없습니다.')}</p>
      ) : (
        <div className="space-y-2 border-l-2 border-neutral-200 dark:border-neutral-800 ml-2 pl-3">
          {history.map((h) => (
            <div key={h.id} className="relative">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-neutral-900 dark:text-white">
                  {h.action === 'CREATE'
                    ? t('최초 등록')
                    : h.action === 'TRANSITION'
                    ? `${h.from_status || ''} ➔ ${h.to_status || ''}`
                    : t('정보 수정')}
                </span>
                <span className="text-[11px] text-neutral-400">
                  {String(h.recorded_at).slice(0, 16).replace('T', ' ')}
                </span>
              </div>
              {h.reason && <p className="text-neutral-600 dark:text-neutral-400">{h.reason}</p>}
              <p className="text-[11px] text-neutral-400">
                {t('담당자')}: {h.recorded_by_name || '담당자'}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

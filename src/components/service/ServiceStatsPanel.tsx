'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { TicketStats } from '@/lib/service/types';

interface ServiceStatsPanelProps {
  stats: TicketStats | null;
  loading: boolean;
}

export default function ServiceStatsPanel({ stats, loading }: ServiceStatsPanelProps) {
  const { t } = useLanguage();

  if (loading) {
    return (
      <div className="bg-white rounded-lg border border-slate-200 p-4 mb-6 animate-pulse">
        <div className="h-4 bg-slate-200 rounded w-1/4 mb-4"></div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="h-16 bg-slate-100 rounded"></div>
          <div className="h-16 bg-slate-100 rounded"></div>
          <div className="h-16 bg-slate-100 rounded"></div>
          <div className="h-16 bg-slate-100 rounded"></div>
        </div>
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="bg-white rounded-lg border border-slate-200 p-4 mb-6 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4 pb-3 border-b border-slate-100">
        <h3 className="text-sm font-semibold text-slate-800">
          {t('AS 접수 및 품질 통계')}
        </h3>
        <div className="text-xs text-slate-500">
          {t('90일 내 재발율')}:{' '}
          <span className="font-bold text-amber-600">{stats.recurrent_rate}%</span> ({stats.recurrent_count}
          {t('건')})
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 mb-4">
        <div className="bg-slate-50 p-2.5 rounded border border-slate-100 text-center">
          <div className="text-xs text-slate-500">{t('전체')}</div>
          <div className="text-lg font-bold text-slate-900">{stats.total_count}</div>
        </div>
        <div className="bg-blue-50 p-2.5 rounded border border-blue-100 text-center">
          <div className="text-xs text-blue-600">{t('접수')}</div>
          <div className="text-lg font-bold text-blue-700">{stats.status_counts.RECEIVED}</div>
        </div>
        <div className="bg-indigo-50 p-2.5 rounded border border-indigo-100 text-center">
          <div className="text-xs text-indigo-600">{t('배정')}</div>
          <div className="text-lg font-bold text-indigo-700">{stats.status_counts.ASSIGNED}</div>
        </div>
        <div className="bg-amber-50 p-2.5 rounded border border-amber-100 text-center">
          <div className="text-xs text-amber-600">{t('수리 중')}</div>
          <div className="text-lg font-bold text-amber-700">{stats.status_counts.IN_REPAIR}</div>
        </div>
        <div className="bg-emerald-50 p-2.5 rounded border border-emerald-100 text-center">
          <div className="text-xs text-emerald-600">{t('완료')}</div>
          <div className="text-lg font-bold text-emerald-700">{stats.status_counts.DONE}</div>
        </div>
        <div className="bg-slate-50 p-2.5 rounded border border-slate-100 text-center">
          <div className="text-xs text-slate-600">{t('종결')}</div>
          <div className="text-lg font-bold text-slate-800">{stats.status_counts.CLOSED}</div>
        </div>
      </div>

      {stats.symptom_breakdown.length > 0 && (
        <div>
          <div className="text-xs font-medium text-slate-500 mb-2">{t('주요 불량 증상 상위 5선')}</div>
          <div className="flex flex-wrap gap-2">
            {stats.symptom_breakdown.map((item, idx) => (
              <span
                key={idx}
                className="inline-flex items-center text-xs px-2.5 py-1 bg-slate-100 text-slate-700 rounded-full"
              >
                <span className="font-semibold mr-1.5 text-slate-900">{idx + 1}.</span>
                {item.symptom}
                <span className="ml-1 text-slate-400">({item.count})</span>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

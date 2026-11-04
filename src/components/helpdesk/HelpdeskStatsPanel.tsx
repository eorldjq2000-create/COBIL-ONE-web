'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { TicketStats } from '@/lib/helpdesk/types';

interface Props {
  stats: TicketStats;
}

export default function HelpdeskStatsPanel({ stats }: Props) {
  const { t } = useLanguage();

  const cards = [
    { label: t('전체 티켓'), count: stats.total, color: 'text-slate-900', bg: 'bg-white' },
    { label: t('접수 대기'), count: stats.open, color: 'text-blue-600', bg: 'bg-blue-50/50' },
    { label: t('처리중'), count: stats.in_progress, color: 'text-amber-600', bg: 'bg-amber-50/50' },
    { label: t('해결 완료'), count: stats.resolved, color: 'text-emerald-600', bg: 'bg-emerald-50/50' },
    { label: t('종결'), count: stats.closed, color: 'text-slate-600', bg: 'bg-slate-50' },
    { label: t('SLA 초과'), count: stats.breached, color: 'text-rose-600', bg: 'bg-rose-50/50' },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 mb-6">
      {cards.map((c, idx) => (
        <div
          key={idx}
          className={`${c.bg} border border-slate-200 rounded-lg p-3 shadow-xs flex flex-col justify-between`}
        >
          <span className="text-xs font-medium text-slate-500">
            {c.label}
          </span>
          <span className={`text-xl font-bold mt-1 font-mono ${c.color}`}>
            {new Intl.NumberFormat('ko-KR').format(c.count || 0)}
          </span>
        </div>
      ))}
    </div>
  );
}

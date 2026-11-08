'use client';

import type { ComponentProps } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import UnavailableFeature from './UnavailableFeature';

interface Props {
  t: (key: string) => string; activeUsers: unknown[]; otherEditors: unknown[];
  inProgressTasks: unknown[]; completedTasks: unknown[]; overdueTasks: unknown[]; tasks: unknown[];
  completionRate: number; assigneeRankings: { assignee: string; total: number; done: number; overdue: number }[];
  upcomingEvents: { id: string; title: string; date: string }[]; activities: unknown[];
  formatRelativeTime: (value: unknown) => string;
}
export function CollabDashboardSection(props: Props) {
  const { t } = useLanguage();
  const cards = [
    [t('진행 중인 Task'), props.inProgressTasks.length], [t('완료된 업무'), props.completedTasks.length],
    [t('마감 연체'), props.overdueTasks.length], [t('전체 업무'), props.tasks.length],
  ];
  return <main className="max-w-7xl mx-auto p-6 space-y-5">
    <h1 className="text-xl font-bold">{t('팀 협업 대시보드')}</h1>
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">{cards.map(([label, count]) =>
      <div key={label} className="border p-4 rounded-xl"><h2>{label}</h2><span>{count}</span></div>)}</div>
    <p>{t('업무 완료율')}: {props.completionRate}%</p>
    <h2>{t('담당자별 업무 현황')}</h2>
    <ul>{props.assigneeRankings.map(rank => <li key={rank.assignee}>
      {rank.assignee}: {rank.done}/{rank.total} · {t('연체')} {rank.overdue}
    </li>)}</ul>
    <h2>{t('다가오는 7일간 전사 일정')}</h2>
    <ul>{props.upcomingEvents.map(event => <li key={event.id}>{event.title} · {event.date}</li>)}</ul>
    <UnavailableFeature title={t("실시간 접속자·활동 피드")} />
  </main>;
}

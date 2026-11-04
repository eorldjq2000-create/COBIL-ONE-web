'use client';

import React from 'react';
import { CheckCircle2, Circle, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { ProjectMilestone } from '@/lib/projects/projectTypes';
import { calculateDaysDifference } from '@/lib/projects/projectDeadline';

interface ProjectMilestonesTabProps {
  milestones: ProjectMilestone[];
  onToggleMilestone: (id: string, completed: boolean) => Promise<boolean>;
}

export default function ProjectMilestonesTab({
  milestones,
  onToggleMilestone,
}: ProjectMilestonesTabProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
        <div>
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
            {t('마일스톤 목록')}
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            {t('프로젝트 핵심 단계별 목표 일정 및 완료 관리')}
          </p>
        </div>
      </div>

      {milestones.length === 0 ? (
        <div className="p-8 text-center text-xs text-neutral-400">
          {t('등록된 마일스톤이 없습니다.')}
        </div>
      ) : (
        <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
          {milestones.map((m) => {
            const diff = calculateDaysDifference(m.target_date);
            const isOverdue = !m.completed && diff < 0;

            return (
              <div
                key={m.id}
                className="py-3 flex items-center justify-between gap-3 hover:bg-neutral-50 dark:hover:bg-neutral-800/30 px-2 rounded-xl transition-colors"
              >
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleMilestone(m.id, !m.completed)}
                    className="text-neutral-400 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors cursor-pointer"
                  >
                    {m.completed ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <Circle className="w-5 h-5" />
                    )}
                  </button>
                  <div>
                    <span
                      className={`text-xs font-semibold block ${
                        m.completed ? 'line-through text-neutral-400' : 'text-neutral-900 dark:text-white'
                      }`}
                    >
                      {m.name}
                    </span>
                    <span className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                      {t('목표일')}: {m.target_date}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isOverdue && (
                    <span className="flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>{Math.abs(diff)}{t('일 지연')}</span>
                    </span>
                  )}
                  {m.completed && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800">
                      {t('완료됨')}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

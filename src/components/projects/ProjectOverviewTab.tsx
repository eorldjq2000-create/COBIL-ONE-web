'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Project, ProjectDeadlineStatus } from '@/lib/projects/projectTypes';

interface ProjectOverviewTabProps {
  project: Project;
  deadlines?: ProjectDeadlineStatus | null;
}

export default function ProjectOverviewTab({ project, deadlines }: ProjectOverviewTabProps) {
  const { t } = useLanguage();

  const completedMilestones = (project.milestones || []).filter((m) => m.completed).length;
  const totalMilestones = (project.milestones || []).length;
  const milestoneProgress = totalMilestones > 0 ? Math.round((completedMilestones / totalMilestones) * 100) : 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs space-y-3.5">
        <h3 className="text-sm font-bold text-neutral-900 dark:text-white border-b border-neutral-100 dark:border-neutral-800 pb-2.5">
          {t('기본 정보')}
        </h3>
        <dl className="space-y-2 text-xs">
          <div className="flex justify-between py-1 border-b border-neutral-50 dark:border-neutral-800/50">
            <dt className="text-neutral-500">{t('고객사')}</dt>
            <dd className="font-medium text-neutral-900 dark:text-white">{project.client_name}</dd>
          </div>
          <div className="flex justify-between py-1 border-b border-neutral-50 dark:border-neutral-800/50">
            <dt className="text-neutral-500">{t('사업 기간')}</dt>
            <dd className="font-mono text-neutral-900 dark:text-white">{project.start} ~ {project.end}</dd>
          </div>
          <div className="flex justify-between py-1 border-b border-neutral-50 dark:border-neutral-800/50">
            <dt className="text-neutral-500">{t('소속 지점')}</dt>
            <dd className="font-medium text-neutral-900 dark:text-white">{project.branch_uid || 'HQ'}</dd>
          </div>
          <div className="flex justify-between py-1 border-b border-neutral-50 dark:border-neutral-800/50">
            <dt className="text-neutral-500">{t('등록 시각')}</dt>
            <dd className="font-mono text-neutral-600 dark:text-neutral-400">{project.created_at}</dd>
          </div>
        </dl>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs space-y-3.5">
        <h3 className="text-sm font-bold text-neutral-900 dark:text-white border-b border-neutral-100 dark:border-neutral-800 pb-2.5">
          {t('일정 및 마일스톤 달성도')}
        </h3>
        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-neutral-500">{t('마일스톤 진행률')}</span>
              <span className="font-semibold text-neutral-900 dark:text-white font-mono">{completedMilestones}/{totalMilestones} ({milestoneProgress}%)</span>
            </div>
            <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                style={{ width: `${milestoneProgress}%` }}
              />
            </div>
          </div>

          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <div className="flex justify-between items-center text-xs">
              <span className="text-neutral-500">{t('잔여 일수')}</span>
              <span className={`font-mono font-bold ${deadlines?.is_overdue ? 'text-rose-600 dark:text-rose-400' : 'text-neutral-900 dark:text-white'}`}>
                {deadlines ? (deadlines.days_remaining >= 0 ? `D-${deadlines.days_remaining}` : `${Math.abs(deadlines.days_remaining)}일 지연`) : '-'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

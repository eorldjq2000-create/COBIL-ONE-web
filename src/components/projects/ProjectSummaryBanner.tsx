'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { Project, ProjectProfitability, ProjectDeadlineStatus } from '@/lib/projects/projectTypes';
import { formatWon, formatSignedWon, formatPercent } from './projectFormatters';
import { PROJECT_STATUS_LABELS, PROJECT_STATUS_BADGE_COLORS } from './projectUiTypes';

interface ProjectSummaryBannerProps {
  project: Project;
  profitability?: ProjectProfitability | null;
  deadlines?: ProjectDeadlineStatus | null;
  onOpenStatusModal?: () => void;
}

export default function ProjectSummaryBanner({
  project,
  profitability,
  deadlines,
  onOpenStatusModal,
}: ProjectSummaryBannerProps) {
  const { t } = useLanguage();

  const budget = profitability?.budget ?? project.budget ?? 0;
  const executionRate = profitability?.budget_execution_rate ?? 0;
  const profit = profitability?.profit ?? 0;
  const statusColor = PROJECT_STATUS_BADGE_COLORS[project.status] || '';
  const statusLabel = PROJECT_STATUS_LABELS[project.status] || project.status;

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-neutral-100 dark:border-neutral-800">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              {project.project_code}
            </span>
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full border ${statusColor}`}>
              {statusLabel}
            </span>
            {deadlines?.is_overdue && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800">
                {t('기한 지연')}
              </span>
            )}
          </div>
          <h2 className="text-lg md:text-xl font-bold text-neutral-900 dark:text-white mt-1.5">
            {project.project_name}
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {project.client_name} · {project.start} ~ {project.end}
          </p>
        </div>

        {onOpenStatusModal && (
          <button
            type="button"
            onClick={onOpenStatusModal}
            className="self-start md:self-auto px-3.5 py-1.5 text-xs font-medium rounded-lg bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 hover:bg-neutral-800 dark:hover:bg-neutral-100 transition-colors cursor-pointer"
          >
            {t('상태 변경')}
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-neutral-700 dark:text-neutral-300 font-mono">
        <div>
          <span className="text-neutral-500 text-xs font-sans mr-1.5">{t('예산')}</span>
          <span className="font-semibold">{formatWon(budget)}</span>
        </div>
        <span className="text-neutral-300 dark:text-neutral-700">·</span>
        <div>
          <span className="text-neutral-500 text-xs font-sans mr-1.5">{t('투입')}</span>
          <span className="font-semibold text-blue-600 dark:text-blue-400">{formatPercent(executionRate)}</span>
        </div>
        <span className="text-neutral-300 dark:text-neutral-700">·</span>
        <div>
          <span className="text-neutral-500 text-xs font-sans mr-1.5">{t('손익')}</span>
          <span className={`font-semibold ${profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {formatSignedWon(profit)}
          </span>
        </div>
      </div>

      <div className="mt-3 w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-300 ${executionRate > 100 ? 'bg-rose-500' : 'bg-blue-600 dark:bg-blue-500'}`}
          style={{ width: `${Math.min(100, Math.max(0, executionRate))}%` }}
        />
      </div>
    </div>
  );
}

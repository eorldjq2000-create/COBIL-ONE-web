'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatWon } from './projectFormatters';

interface ProjectWbsTabProps {
  timesheets: Array<{
    id: string;
    task_name?: string;
    assignee_name?: string;
    planned_hours?: number;
    actual_hours?: number;
    hourly_rate?: number;
    status?: string;
    [key: string]: unknown;
  }>;
}

export default function ProjectWbsTab({ timesheets }: ProjectWbsTabProps) {
  const { t } = useLanguage();

  const totalPlannedHours = timesheets.reduce((acc, cur) => acc + (Number(cur.planned_hours) || 0), 0);
  const totalActualHours = timesheets.reduce((acc, cur) => acc + (Number(cur.actual_hours) || 0), 0);
  const totalLaborCost = timesheets.reduce((acc, cur) => {
    const hours = Number(cur.actual_hours) || 0;
    const rate = Number(cur.hourly_rate) || 50000;
    return acc + Math.round(hours * rate);
  }, 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-xs font-mono">
        <div>
          <span className="text-neutral-500 text-xs font-sans block">{t('계획 공수')}</span>
          <span className="text-base font-bold text-neutral-900 dark:text-white">{totalPlannedHours}h</span>
        </div>
        <div>
          <span className="text-neutral-500 text-xs font-sans block">{t('실투입 공수')}</span>
          <span className="text-base font-bold text-blue-600 dark:text-blue-400">{totalActualHours}h</span>
        </div>
        <div>
          <span className="text-neutral-500 text-xs font-sans block">{t('총 노무원가')}</span>
          <span className="text-base font-bold text-neutral-900 dark:text-white">{formatWon(totalLaborCost)}</span>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden shadow-xs">
        <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800">
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white">
            {t('연결된 WBS 작업 내역')}
          </h3>
        </div>

        {timesheets.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-400">
            {t('연결된 WBS 작업이 없습니다. WBS 타임시트에서 본 프로젝트를 지정해 작업을 생성해 주세요.')}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500 border-b border-neutral-200 dark:border-neutral-800 font-medium">
                <tr>
                  <th className="px-4 py-2.5">{t('작업명')}</th>
                  <th className="px-4 py-2.5">{t('담당자')}</th>
                  <th className="px-4 py-2.5 text-right font-mono">{t('계획(h)')}</th>
                  <th className="px-4 py-2.5 text-right font-mono">{t('실투입(h)')}</th>
                  <th className="px-4 py-2.5 text-right font-mono">{t('노무비')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/60 font-mono">
                {timesheets.map((ts) => {
                  const hours = Number(ts.actual_hours) || 0;
                  const rate = Number(ts.hourly_rate) || 50000;
                  const cost = Math.round(hours * rate);

                  return (
                    <tr key={ts.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30">
                      <td className="px-4 py-2.5 font-sans font-medium text-neutral-900 dark:text-white">{ts.task_name || '-'}</td>
                      <td className="px-4 py-2.5 font-sans text-neutral-600 dark:text-neutral-400">{ts.assignee_name || '-'}</td>
                      <td className="px-4 py-2.5 text-right text-neutral-600 dark:text-neutral-400">{ts.planned_hours || 0}h</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-blue-600 dark:text-blue-400">{ts.actual_hours || 0}h</td>
                      <td className="px-4 py-2.5 text-right text-neutral-900 dark:text-white">{formatWon(cost)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

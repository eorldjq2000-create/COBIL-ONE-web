'use client';

import React from 'react';
import { formatKstDateTime } from '@/lib/kst';
import { CronStatusBadge } from './CronStatusBadge';
import { ListFilter } from 'lucide-react';

export interface CronSummaryItem {
  name: string;
  schedule: string;
  last_run_at: string | null;
  last_ok: boolean | null;
  consecutive_failures: number;
  last_ok_at: string | null;
  last_ms: number | null;
  last_processed: number | null;
  status: 'OK' | 'FAIL' | 'IDLE';
}

interface CronTableProps {
  crons: CronSummaryItem[];
  onSelectCron: (name: string) => void;
}

export function CronTable({ crons, onSelectCron }: CronTableProps) {
  if (crons.length === 0) {
    return (
      <div className="text-center py-16 text-neutral-400 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl">
        표시할 크론 작업이 없습니다.
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-neutral-50 dark:bg-neutral-800/60 text-neutral-500 dark:text-neutral-400 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="px-5 py-3.5 font-medium">크론 작업명</th>
              <th className="px-5 py-3.5 font-medium">실행 주기</th>
              <th className="px-5 py-3.5 font-medium">상태</th>
              <th className="px-5 py-3.5 font-medium">마지막 실행(KST)</th>
              <th className="px-5 py-3.5 font-medium">연속 실패</th>
              <th className="px-5 py-3.5 font-medium text-right">기록 상세</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {crons.map((cron) => {
              const isFailing = cron.status === 'FAIL';
              return (
                <tr
                  key={cron.name}
                  className={`hover:bg-neutral-50/70 dark:hover:bg-neutral-800/40 transition-colors ${
                    isFailing ? 'bg-rose-50/20 dark:bg-rose-950/10' : ''
                  }`}
                >
                  <td className="px-5 py-4 font-mono font-medium text-neutral-900 dark:text-white">
                    {cron.name}
                  </td>
                  <td className="px-5 py-4 text-neutral-600 dark:text-neutral-400 text-xs">
                    {cron.schedule}
                  </td>
                  <td className="px-5 py-4">
                    <CronStatusBadge
                      status={cron.status}
                      consecutiveFailures={cron.consecutive_failures}
                    />
                  </td>
                  <td className="px-5 py-4 text-neutral-600 dark:text-neutral-400 text-xs font-mono whitespace-nowrap">
                    {cron.last_run_at ? formatKstDateTime(cron.last_run_at) : '-'}
                  </td>
                  <td className="px-5 py-4 text-xs font-semibold">
                    {cron.consecutive_failures > 0 ? (
                      <span className="text-rose-600 dark:text-rose-400">
                        {cron.consecutive_failures}회
                      </span>
                    ) : (
                      <span className="text-neutral-400">0</span>
                    )}
                  </td>
                  <td className="px-5 py-4 text-right">
                    <button
                      onClick={() => onSelectCron(cron.name)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg transition-colors"
                    >
                      <ListFilter className="w-3.5 h-3.5" />
                      이력 확인
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

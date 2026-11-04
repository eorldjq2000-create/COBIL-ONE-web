'use client';

import React, { useState } from 'react';
import { CheckCircle2, AlertTriangle, Minus, Calendar, Database } from 'lucide-react';
import { formatKstDate, formatKstDateTime } from '@/lib/kst';

export interface BackupRunSummary {
  id: string;
  started_at: string | null;
  ok: boolean;
  ms: number | null;
  meta: {
    bytes?: number | null;
    collections?: any;
    bucket_path?: string | null;
  } | null;
}

interface BackupCalendarProps {
  backups: BackupRunSummary[];
}

export function BackupCalendar({ backups }: BackupCalendarProps) {
  const [selectedBackup, setSelectedBackup] = useState<BackupRunSummary | null>(null);

  // Generate the last 30 days in KST
  const days: { dateStr: string; dateObj: Date; label: string }[] = [];
  const now = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
    const dateStr = formatKstDate(d);
    const month = d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric' });
    const day = d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul', day: 'numeric' });
    days.push({ dateStr, dateObj: d, label: `${month} ${day}` });
  }

  // Map backups by date string
  const backupMap = new Map<string, BackupRunSummary[]>();
  for (const b of backups) {
    if (b.started_at) {
      const bDateStr = formatKstDate(b.started_at);
      const list = backupMap.get(bDateStr) || [];
      list.push(b);
      backupMap.set(bDateStr, list);
    }
  }

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
      <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div className="flex items-center gap-2">
          <Calendar className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-base font-bold text-neutral-900 dark:text-white">
            최근 30일 Firestore 자동 백업 현황 (DPA 부속서 3)
          </h2>
        </div>
        <div className="flex items-center gap-3 text-xs text-neutral-500">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 inline-block" /> 성공
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block" /> 실패
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-neutral-300 dark:bg-neutral-700 inline-block" /> 미실행
          </span>
        </div>
      </div>

      <div className="grid grid-cols-5 sm:grid-cols-6 md:grid-cols-10 gap-2.5">
        {days.map((day) => {
          const runsOnDay = backupMap.get(day.dateStr) || [];
          const hasFail = runsOnDay.some((r) => !r.ok);
          const hasSuccess = runsOnDay.some((r) => r.ok);

          let bgClass = 'bg-neutral-100 text-neutral-400 dark:bg-neutral-800 dark:text-neutral-500';
          let borderClass = 'border-transparent';
          let icon = <Minus className="w-3.5 h-3.5" />;

          if (hasFail) {
            bgClass = 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400';
            borderClass = 'border-rose-300 dark:border-rose-900';
            icon = <AlertTriangle className="w-3.5 h-3.5" />;
          } else if (hasSuccess) {
            bgClass = 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400';
            borderClass = 'border-emerald-300 dark:border-emerald-900';
            icon = <CheckCircle2 className="w-3.5 h-3.5" />;
          }

          const latestRun = runsOnDay[runsOnDay.length - 1];

          return (
            <button
              key={day.dateStr}
              type="button"
              onClick={() => latestRun && setSelectedBackup(latestRun)}
              disabled={!latestRun}
              className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all ${bgClass} ${borderClass} ${
                latestRun ? 'cursor-pointer hover:scale-105 hover:shadow-sm' : 'cursor-default opacity-80'
              }`}
            >
              <span className="text-[11px] font-mono font-medium leading-none">{day.label}</span>
              <span className="mt-0.5">{icon}</span>
            </button>
          );
        })}
      </div>

      {selectedBackup && (
        <div className="mt-4 p-4 rounded-xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 text-xs space-y-2 animate-in fade-in">
          <div className="flex items-center justify-between font-semibold text-neutral-900 dark:text-white">
            <span className="flex items-center gap-1.5">
              <Database className="w-4 h-4 text-indigo-500" />
              백업 상세 내역
            </span>
            <button
              onClick={() => setSelectedBackup(null)}
              className="text-neutral-400 hover:text-neutral-700 dark:hover:text-white"
            >
              닫기
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-neutral-600 dark:text-neutral-300">
            <div>
              시각:{' '}
              <span className="font-mono font-medium">
                {selectedBackup.started_at ? formatKstDateTime(selectedBackup.started_at) : '-'}
              </span>
            </div>
            <div>
              소요 시간:{' '}
              <span className="font-mono font-medium">
                {typeof selectedBackup.ms === 'number' ? `${selectedBackup.ms}ms` : '-'}
              </span>
            </div>
            <div>
              대상 컬렉션:{' '}
              <span className="font-mono font-medium">
                {String(selectedBackup.meta?.collections || 'ALL')}
              </span>
            </div>
            <div>
              저장 경로:{' '}
              <span className="font-mono font-medium text-[11px] truncate block">
                {selectedBackup.meta?.bucket_path || '-'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

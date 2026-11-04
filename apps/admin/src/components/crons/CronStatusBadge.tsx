'use client';

import React from 'react';
import { CheckCircle2, AlertTriangle, Clock } from 'lucide-react';

interface CronStatusBadgeProps {
  status: 'OK' | 'FAIL' | 'IDLE';
  consecutiveFailures?: number;
}

export function CronStatusBadge({ status, consecutiveFailures = 0 }: CronStatusBadgeProps) {
  if (status === 'FAIL') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-400 border border-rose-200 dark:border-rose-900">
        <AlertTriangle className="w-3.5 h-3.5" />
        실패 {consecutiveFailures > 0 ? `(${consecutiveFailures}회)` : ''}
      </span>
    );
  }

  if (status === 'IDLE') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-700">
        <Clock className="w-3.5 h-3.5" />
        24시간 이상 미실행
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900">
      <CheckCircle2 className="w-3.5 h-3.5" />
      정상
    </span>
  );
}

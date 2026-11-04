'use client';

import React from 'react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';

interface DrillWarningBannerProps {
  warning: boolean;
  currentQuarter: string;
  daysLeft: number;
}

export function DrillWarningBanner({
  warning,
  currentQuarter,
  daysLeft,
}: DrillWarningBannerProps) {
  if (!warning) return null;

  return (
    <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 flex items-start gap-3 shadow-sm animate-in fade-in duration-200">
      <div className="p-2 rounded-xl bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-400 shrink-0">
        <ShieldAlert className="w-5 h-5" />
      </div>
      <div className="flex-1">
        <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          분기 복구 연습 미수행 경고 ({currentQuarter})
        </h3>
        <p className="text-xs text-amber-700 dark:text-amber-300 mt-1 leading-relaxed">
          이번 분기({currentQuarter}) 복구 연습이 아직 진행되지 않았습니다. 분기 종료까지 약{' '}
          <span className="font-bold underline">{daysLeft}일</span> 남았습니다.
          DPA 부속서 3 규정 준수를 위해 정기 복구 연습을 조속히 수행하고 기록을 남겨주세요.
        </p>
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import { AlertCircle, HardDrive } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { DocUsageSummary } from '@/lib/docs/docTypes';
import { formatBytes } from './docUiTypes';

interface DocQuotaBarProps {
  usage: DocUsageSummary | null;
  isStorageMissing?: boolean;
}

export default function DocQuotaBar({ usage, isStorageMissing }: DocQuotaBarProps) {
  const { t } = useLanguage();

  if (isStorageMissing) {
    return (
      <div className="flex items-center gap-2 p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl text-xs text-amber-800 dark:text-amber-300">
        <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400" />
        <span>{t('파일 저장소가 아직 연결되지 않았습니다. 관리자에게 문의하세요.')}</span>
      </div>
    );
  }

  if (!usage) return null;

  const used = usage.bytes_total || 0;
  const max = usage.max_bytes || 5368709120;
  const pct = Math.min(100, Math.max(0, (used / max) * 100));
  const pctFormatted = new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 1 }).format(pct);

  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 p-3 bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs">
      <div className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400">
        <HardDrive className="w-4 h-4 text-neutral-500" />
        <span className="font-medium">{t('저장 용량')}</span>
        <span className="font-semibold text-neutral-900 dark:text-neutral-200">
          {formatBytes(used)} / {formatBytes(max)} ({pctFormatted}%)
        </span>
      </div>
      <div className="w-full sm:w-48 h-2 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${
            pct > 90 ? 'bg-rose-500' : pct > 75 ? 'bg-amber-500' : 'bg-indigo-600'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

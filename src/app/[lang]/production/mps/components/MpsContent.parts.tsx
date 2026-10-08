import React from 'react';
import { Cpu } from 'lucide-react';

interface MpsMoldSafeguardCardProps {
  moldResult: {
    title: string;
    badgeColor: string;
    equipmentName: string;
    equipmentId: string;
    wearPercent: number;
    guideline: string;
  };
  primaryMold: {
    currentShots: number;
    maxShots: number;
  };
  t: (key: string) => string;
}

export function MpsMoldSafeguardCard({
  moldResult,
  primaryMold,
  t,
}: MpsMoldSafeguardCardProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
      <div className="flex justify-between items-center">
        <h3 className="font-bold text-sm flex items-center gap-1.5">
          <Cpu className="w-4 h-4 text-amber-500" /> {t('금형 누적 타발수 & 예방 보전 (Stamping Counter)')}
        </h3>
        <span
          className={`px-2.5 py-1 rounded font-bold text-[11px] ${
            moldResult.badgeColor === 'rose'
              ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
              : moldResult.badgeColor === 'amber'
              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
              : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
          }`}
        >
          {moldResult.title}
        </span>
      </div>

      <div className="p-4 bg-amber-50/60 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/40 rounded-xl space-y-2">
        <div className="flex justify-between items-center font-bold">
          <span>
            {moldResult.equipmentName} ({moldResult.equipmentId})
          </span>
          <span className="font-mono text-amber-700 dark:text-amber-400">
            {primaryMold.currentShots.toLocaleString()} / {primaryMold.maxShots.toLocaleString()} {t('타발')} ({moldResult.wearPercent}%)
          </span>
        </div>

        <div className="w-full h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
          <div
            style={{ width: `${moldResult.wearPercent}%` }}
            className={`h-full transition-all ${
              moldResult.badgeColor === 'rose'
                ? 'bg-rose-500'
                : moldResult.badgeColor === 'amber'
                ? 'bg-amber-500'
                : 'bg-emerald-500'
            }`}
          />
        </div>
        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
          * {moldResult.guideline}
        </p>
      </div>
    </div>
  );
}

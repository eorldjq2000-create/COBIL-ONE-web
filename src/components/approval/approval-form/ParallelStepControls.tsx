"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Users, Layers, Unlink } from 'lucide-react';

export interface ParallelStepControlsProps {
  mode: 'ALL' | 'ANY';
  approverCount: number;
  onModeChange: (mode: 'ALL' | 'ANY') => void;
  onUnbundle: () => void;
}

const unbundleBtnCls = [
  "flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-gray-500",
  "hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400",
  "bg-gray-100 hover:bg-red-50 dark:bg-neutral-700 dark:hover:bg-red-950/40 rounded transition"
].join(" ");

export function ParallelStepControls({
  mode,
  approverCount,
  onModeChange,
  onUnbundle,
}: ParallelStepControlsProps) {
  const { t } = useLanguage();

  return (
    <div
      className="flex flex-col gap-2 p-2.5 bg-white/80 dark:bg-neutral-800/80 rounded-xl border border-indigo-200 dark:border-indigo-700/60 shadow-sm text-xs"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-bold text-indigo-900 dark:text-indigo-200">
          <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          <span>{t('합의 단계')} ({approverCount}{t('명')})</span>
        </div>
        <button
          type="button"
          onClick={onUnbundle}
          className={unbundleBtnCls}
          title={t('단계 풀기')}
        >
          <Unlink className="w-3 h-3" />
          {t('단계 풀기')}
        </button>
      </div>

      <div className="flex items-center gap-4 text-[11px]">
        <span className="font-semibold text-gray-600 dark:text-gray-300">{t('방식')}:</span>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="radio"
            name={`parallel-mode-${approverCount}`}
            checked={mode === 'ALL'}
            onChange={() => onModeChange('ALL')}
            className="text-indigo-600 focus:ring-indigo-500"
          />
          <span className={mode === 'ALL' ? 'font-bold text-indigo-700 dark:text-indigo-300' : 'text-gray-600 dark:text-gray-400'}>
            {t('전원 합의')} (ALL)
          </span>
        </label>
        <label className="flex items-center gap-1 cursor-pointer">
          <input
            type="radio"
            name={`parallel-mode-${approverCount}`}
            checked={mode === 'ANY'}
            onChange={() => onModeChange('ANY')}
            className="text-indigo-600 focus:ring-indigo-500"
          />
          <span className={mode === 'ANY' ? 'font-bold text-indigo-700 dark:text-indigo-300' : 'text-gray-600 dark:text-gray-400'}>
            {t('1인 이상')} (ANY)
          </span>
        </label>
      </div>
    </div>
  );
}

export interface BundleButtonProps {
  onBundle: () => void;
  disabled?: boolean;
}

const bundleBtnCls = [
  "flex items-center gap-1 px-2 py-1 text-[10px] font-bold text-indigo-700 dark:text-indigo-300",
  "bg-indigo-100 hover:bg-indigo-200 dark:bg-indigo-900/40 dark:hover:bg-indigo-800/60 rounded-lg transition disabled:opacity-40"
].join(" ");

export function BundleButton({ onBundle, disabled = false }: BundleButtonProps) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      onClick={onBundle}
      disabled={disabled}
      className={bundleBtnCls}
      title={t('앞 결재자와 합의로 묶기')}
    >
      <Layers className="w-3 h-3" />
      {t('앞 결재자와 합의')}
    </button>
  );
}

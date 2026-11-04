'use client';

import React from 'react';
import { RotateCw, ShieldAlert } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { getStatusBadgeVariant } from './formatters';
import type { FiscalYearStatus } from './types';

interface YearCloseHeaderProps {
  year: number;
  onYearChange: (year: number) => void;
  status: FiscalYearStatus;
  isLoading: boolean;
  onRefresh: () => void;
  isBranchUser: boolean;
  isMasterOrAdmin: boolean;
}

export function YearCloseHeader({
  year,
  onYearChange,
  status,
  isLoading,
  onRefresh,
  isBranchUser,
  isMasterOrAdmin,
}: YearCloseHeaderProps) {
  const { t } = useLanguage();
  const badge = getStatusBadgeVariant(status);

  const statusLabel =
    status === 'CLOSED'
      ? t('마감')
      : status === 'CLOSING'
      ? t('결산 중')
      : t('열림');

  const years = [year - 2, year - 1, year, year + 1];

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-neutral-100">
          {t('연말 결산')}
        </h1>
        <div className="flex items-center gap-2">
          <label htmlFor="year-select" className="sr-only">
            {t('회계연도')}
          </label>
          <select
            id="year-select"
            value={year}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm font-semibold text-neutral-800 shadow-xs focus:border-blue-500 focus:outline-hidden focus:ring-2 focus:ring-blue-500/20 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-200"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.bg} ${badge.color} ${badge.border}`}
        >
          {t('상태')}: {statusLabel}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {isBranchUser && (
          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
            <ShieldAlert className="h-3.5 w-3.5" />
            {t('지점 사용자는 조회만 가능합니다.')}
          </span>
        )}
        {!isMasterOrAdmin && !isBranchUser && (
          <span className="inline-flex items-center rounded-md bg-neutral-100 px-2 py-1 text-xs font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
            {t('조회 전용')}
          </span>
        )}
        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          aria-label={t('새로고침')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50 disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 dark:hover:bg-neutral-700"
        >
          <RotateCw className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          {t('새로고침')}
        </button>
      </div>
    </div>
  );
}

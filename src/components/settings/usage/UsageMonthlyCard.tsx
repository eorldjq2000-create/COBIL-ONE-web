import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useUsageMonthly } from './useUsageMonthly';
import { monthLabel, monthNav, usageLines, isEmptyUsage } from './usageView.logic';

export default function UsageMonthlyCard() {
  const { t } = useLanguage();
  const [selectedMonth, setSelectedMonth] = useState<string | null>(null);
  const { status, data, reload } = useUsageMonthly(selectedMonth);

  if (status === 'forbidden' || (data && data.view === 'tracking')) {
    return null;
  }

  const activeMonth = data?.month ?? selectedMonth ?? data?.current_month ?? '';
  const currentMonth = data?.current_month ?? activeMonth;
  const nav =
    activeMonth && currentMonth
      ? monthNav(activeMonth, currentMonth)
      : { prev: null, next: null };

  const lines = data ? usageLines(data, t) : [];
  const empty = data ? isEmptyUsage(data) : false;

  return (
    <div className="p-4 sm:p-6 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-zinc-100 dark:border-zinc-700/60 pb-3">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t('사용량')}
          </h3>
          {activeMonth && (
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-medium">
              {monthLabel(activeMonth, t)}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 self-end sm:self-auto">
          <button
            type="button"
            onClick={() => nav.prev && setSelectedMonth(nav.prev)}
            disabled={!nav.prev || status === 'loading'}
            aria-label={t('이전 달')}
            className="min-h-[44px] px-3 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-50 dark:hover:bg-zinc-700/50 transition-colors"
          >
            {t('이전 달')}
          </button>
          <button
            type="button"
            onClick={() => nav.next && setSelectedMonth(nav.next)}
            disabled={!nav.next || status === 'loading'}
            aria-label={t('다음 달')}
            className="min-h-[44px] px-3 py-2 text-xs font-medium rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-zinc-50 dark:hover:bg-zinc-700/50 transition-colors"
          >
            {t('다음 달')}
          </button>
        </div>
      </div>

      {status === 'loading' && (
        <div className="space-y-3" data-testid="usage-skeletons">
          <div className="h-14 bg-zinc-100 dark:bg-zinc-700/50 rounded-lg animate-pulse" />
          <div className="h-14 bg-zinc-100 dark:bg-zinc-700/50 rounded-lg animate-pulse" />
          <div className="h-14 bg-zinc-100 dark:bg-zinc-700/50 rounded-lg animate-pulse" />
        </div>
      )}

      {status === 'error' && (
        <div className="py-6 text-center space-y-3">
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {t('사용량을 불러오지 못했습니다')}
          </p>
          <button
            type="button"
            onClick={reload}
            className="min-h-[44px] px-4 py-2 text-xs font-medium rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 hover:opacity-90"
          >
            {t('다시 시도')}
          </button>
        </div>
      )}

      {status === 'ready' && empty && (
        <div className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-400">
          {t('이 달 사용 기록이 없습니다.')}
        </div>
      )}

      {status === 'ready' && !empty && (
        <div className="space-y-3">
          {lines.map((line) => (
            <div
              key={line.key}
              className="p-3.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-900/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 text-xs"
            >
              <div className="space-y-0.5">
                <div className="font-medium text-zinc-900 dark:text-zinc-100">{line.title}</div>
                {line.note && (
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{line.note}</div>
                )}
              </div>
              <div className="text-left sm:text-right space-y-0.5">
                <div className="font-semibold text-zinc-900 dark:text-zinc-100">{line.main}</div>
                {line.sub && (
                  <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{line.sub}</div>
                )}
              </div>
            </div>
          ))}
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-1">
            {t('실패·취소 건은 세지 않고 차감 코인은 반환됩니다.')}
          </p>
        </div>
      )}
    </div>
  );
}

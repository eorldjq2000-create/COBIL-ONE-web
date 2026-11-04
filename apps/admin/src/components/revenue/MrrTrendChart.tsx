import { useState } from 'react';
import { MonthlyRevenueSnapshot } from '@/lib/revenue/types';
import { formatWon, formatYearMonth } from './formatters';

interface MrrTrendChartProps {
  history: MonthlyRevenueSnapshot[];
  loading?: boolean;
}

export function MrrTrendChart({ history, loading }: MrrTrendChartProps) {
  const [hoveredMonth, setHoveredMonth] = useState<MonthlyRevenueSnapshot | null>(null);

  if (loading) {
    return (
      <div className="p-6 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 shadow-sm">
        <div className="h-6 w-48 bg-neutral-100 dark:bg-neutral-800 rounded animate-pulse mb-6" />
        <div className="h-64 bg-neutral-100 dark:bg-neutral-800 rounded animate-pulse" />
      </div>
    );
  }

  const maxMrr = Math.max(...history.map((s) => s.mrr || 0), 100000);
  const activeSnap = hoveredMonth || (history.length > 0 ? history[history.length - 1] : null);

  return (
    <div className="p-6 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200/80 dark:border-neutral-800 shadow-sm">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
            12개월 MRR 추이 및 구성
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            월별 구독료 총액(MRR) 및 신규·확장·이탈 변동
          </p>
        </div>

        {/* Legend */}
        <div className="flex items-center gap-4 text-xs text-neutral-600 dark:text-neutral-400">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-blue-500" />
            <span>기본 유지</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
            <span>신규/확장</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-400" />
            <span>이탈/축소</span>
          </div>
        </div>
      </div>

      {/* Pure CSS Bar Chart */}
      <div className="h-64 flex items-end gap-2 sm:gap-3 pt-6 pb-2 border-b border-neutral-100 dark:border-neutral-800">
        {history.map((snap) => {
          const mrr = snap.mrr || 0;
          const heightPct = Math.min(Math.max((mrr / maxMrr) * 100, 4), 100);
          const isSelected = activeSnap?.month === snap.month;

          return (
            <div
              key={snap.month}
              onMouseEnter={() => setHoveredMonth(snap)}
              className="flex-1 flex flex-col items-center h-full justify-end group cursor-pointer"
            >
              <div className="w-full flex flex-col justify-end h-full px-0.5">
                <div
                  style={{ height: `${heightPct}%` }}
                  className={`w-full rounded-t-md transition-all duration-200 relative flex flex-col justify-end ${
                    isSelected
                      ? 'bg-blue-600 ring-2 ring-blue-400 ring-offset-2 dark:ring-offset-neutral-900'
                      : 'bg-blue-500/80 hover:bg-blue-500'
                  }`}
                >
                  {snap.new_mrr > 0 && (
                    <div
                      style={{ height: `${Math.min((snap.new_mrr / mrr) * 100, 40)}%` }}
                      className="w-full bg-emerald-400 rounded-t-sm"
                    />
                  )}
                </div>
              </div>
              <span className={`text-[10px] mt-2 transition-colors ${
                isSelected ? 'font-bold text-blue-600 dark:text-blue-400' : 'text-neutral-400'
              }`}>
                {formatYearMonth(snap.month)}
              </span>
            </div>
          );
        })}
      </div>

      {/* Selected Month Detail Strip */}
      {activeSnap && (
        <div className="mt-4 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex flex-wrap items-center justify-between gap-4 text-xs">
          <div>
            <span className="font-bold text-neutral-900 dark:text-white mr-2">
              {formatYearMonth(activeSnap.month)} 상세:
            </span>
            <span className="text-neutral-500">MRR </span>
            <span className="font-semibold text-neutral-900 dark:text-white mr-3">
              {formatWon(activeSnap.mrr)}
            </span>
            <span className="text-neutral-500">순매출 </span>
            <span className="font-semibold text-neutral-900 dark:text-white mr-3">
              {formatWon(activeSnap.net_revenue)}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-emerald-600 dark:text-emerald-400">
              신규 +{formatWon(activeSnap.new_mrr)}
            </span>
            <span className="text-blue-600 dark:text-blue-400">
              확장 +{formatWon(activeSnap.expansion_mrr)}
            </span>
            <span className="text-rose-500">
              이탈 -{formatWon(activeSnap.churned_mrr)}
            </span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
              activeSnap.is_finalized
                ? 'bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300'
                : 'bg-blue-100 dark:bg-blue-900/50 text-blue-700 dark:text-blue-300'
            }`}>
              {activeSnap.is_finalized ? '확정' : '당월 집계중'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

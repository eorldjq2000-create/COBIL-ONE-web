"use client";

import React from 'react';
import { MonthlyPnlResult } from '@/lib/finance/monthlyPnl';

const fmtNum = (n: number) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

interface MonthlyPnlTableProps {
  data: MonthlyPnlResult | null | undefined;
  isLoading?: boolean;
  t: (key: string) => string;
}

export function MonthlyPnlTable({ data, isLoading, t }: MonthlyPnlTableProps) {
  if (isLoading) {
    return <div className="p-12 text-center text-sm text-gray-400">{t('조회 중...')}</div>;
  }

  if (!data || !data.rows || data.rows.length === 0) {
    return <div className="p-12 text-center text-sm text-gray-400">{t('내역이 없습니다')}</div>;
  }

  const maxVal = Math.max(
    ...data.rows.map((r) => Math.max(r.revenue, r.expense, 1)),
    1
  );

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-gray-50 dark:bg-neutral-800/60 border-b border-gray-200 dark:border-neutral-800 font-bold text-gray-600 dark:text-neutral-300">
              <tr>
                <th className="py-3 px-4">{t('월')}</th>
                <th className="py-3 px-4 text-right">{t('수익 (매출)')}</th>
                <th className="py-3 px-4 text-right">{t('비용')}</th>
                <th className="py-3 px-4 text-right">{t('당기순손익')}</th>
                <th className="py-3 px-4 text-center min-w-[140px]">{t('수익/비용 추이')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-mono">
              {data.rows.map((row) => {
                const revWidth = Math.round((row.revenue / maxVal) * 100);
                const expWidth = Math.round((row.expense / maxVal) * 100);
                const isNetPositive = row.netIncome >= 0;

                return (
                  <tr key={row.month} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/40">
                    <td className="py-3 px-4 font-semibold text-gray-900 dark:text-white">
                      {row.month}
                    </td>
                    <td className="py-3 px-4 text-right text-blue-600 dark:text-blue-400 font-bold">
                      {fmtNum(row.revenue)} {t('원')}
                    </td>
                    <td className="py-3 px-4 text-right text-rose-600 dark:text-rose-400 font-bold">
                      {fmtNum(row.expense)} {t('원')}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-extrabold ${
                        isNetPositive
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-red-600 dark:text-red-400'
                      }`}
                    >
                      {fmtNum(row.netIncome)} {t('원')}
                    </td>
                    <td className="py-3 px-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] w-6 text-blue-600 font-sans">{t('수익')}</span>
                          <div className="flex-1 bg-gray-100 dark:bg-neutral-800 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="bg-blue-500 h-full rounded-full transition-all"
                              style={{ width: `${revWidth}%` }}
                            />
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] w-6 text-rose-600 font-sans">{t('비용')}</span>
                          <div className="flex-1 bg-gray-100 dark:bg-neutral-800 rounded-full h-1.5 overflow-hidden">
                            <div
                              className="bg-rose-500 h-full rounded-full transition-all"
                              style={{ width: `${expWidth}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="bg-gray-50/90 dark:bg-neutral-800/80 border-t-2 border-gray-300 dark:border-neutral-700 font-bold text-xs">
              <tr>
                <td className="py-3.5 px-4 font-bold text-gray-900 dark:text-white">{t('합계')}</td>
                <td className="py-3.5 px-4 text-right text-blue-600 dark:text-blue-400 font-extrabold">
                  {fmtNum(data.totals.revenue)} {t('원')}
                </td>
                <td className="py-3.5 px-4 text-right text-rose-600 dark:text-rose-400 font-extrabold">
                  {fmtNum(data.totals.expense)} {t('원')}
                </td>
                <td
                  className={`py-3.5 px-4 text-right font-black ${
                    data.totals.netIncome >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {fmtNum(data.totals.netIncome)} {t('원')}
                </td>
                <td className="py-3.5 px-4 text-center text-gray-400 font-sans text-[11px]">
                  {data.rows.length}{t('개월 추이')}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}

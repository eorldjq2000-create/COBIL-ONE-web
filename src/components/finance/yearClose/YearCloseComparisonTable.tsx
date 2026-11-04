'use client';

import React from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatAmount } from './formatters';
import type { BalanceComparisonRow } from './types';

interface YearCloseComparisonTableProps {
  rows: BalanceComparisonRow[];
  year: number;
}

export function YearCloseComparisonTable({ rows, year }: YearCloseComparisonTableProps) {
  const { t } = useLanguage();

  const allMatched = rows.length > 0 && rows.every((r) => r.matched);
  const totalClosing = rows.reduce((sum, r) => sum + r.closingBalance, 0);
  const totalOpening = rows.reduce((sum, r) => sum + r.openingBalance, 0);

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
            {t('재무상태표 비교 (12/31 vs 1/1)')}
          </h3>
          <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
            {year}{t('년 12월 31일 결산 잔액과')} {year + 1}{t('년 1월 1일 차기 기초 잔액 대조')}
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-full bg-neutral-100 px-3 py-1 text-xs font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
          {allMatched ? (
            <>
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t('1원 일치 검증 완료')}</span>
            </>
          ) : (
            <>
              <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
              <span>{t('불일치 항목 존재')}</span>
            </>
          )}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-neutral-200/70 dark:border-neutral-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-50 font-semibold text-neutral-700 dark:bg-neutral-800/60 dark:text-neutral-300">
            <tr>
              <th className="px-3.5 py-2.5">{t('계정과목')}</th>
              <th className="px-3.5 py-2.5 text-right">{year}-12-31 ({t('결산일')})</th>
              <th className="px-3.5 py-2.5 text-right">{year + 1}-01-01 ({t('차기 기초')})</th>
              <th className="px-3.5 py-2.5 text-right">{t('차액')}</th>
              <th className="px-3.5 py-2.5 text-center">{t('일치 여부')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-neutral-400">
                  {t('대조할 이월 잔액 내역이 없습니다.')}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.code} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                  <td className="px-3.5 py-2 text-neutral-800 dark:text-neutral-200 font-medium">
                    {row.name} <span className="text-neutral-400">({row.code})</span>
                  </td>
                  <td className="px-3.5 py-2 text-right font-mono text-neutral-700 dark:text-neutral-300">
                    {formatAmount(row.closingBalance)} {t('원')}
                  </td>
                  <td className="px-3.5 py-2 text-right font-mono text-neutral-700 dark:text-neutral-300">
                    {formatAmount(row.openingBalance)} {t('원')}
                  </td>
                  <td className="px-3.5 py-2 text-right font-mono text-neutral-600 dark:text-neutral-400">
                    {formatAmount(row.diff)} {t('원')}
                  </td>
                  <td className="px-3.5 py-2 text-center">
                    {row.matched ? (
                      <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-2xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {t('일치')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md bg-rose-50 px-2 py-0.5 text-2xs font-semibold text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
                        {t('불일치')}
                      </span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot className="border-t border-neutral-200 bg-neutral-50/80 font-semibold text-neutral-800 dark:border-neutral-800 dark:bg-neutral-800/80 dark:text-neutral-200">
            <tr>
              <td className="px-3.5 py-2.5">{t('합계')}</td>
              <td className="px-3.5 py-2.5 text-right font-mono">
                {formatAmount(totalClosing)} {t('원')}
              </td>
              <td className="px-3.5 py-2.5 text-right font-mono">
                {formatAmount(totalOpening)} {t('원')}
              </td>
              <td className="px-3.5 py-2.5 text-right font-mono">
                {formatAmount(Math.abs(totalClosing - totalOpening))} {t('원')}
              </td>
              <td className="px-3.5 py-2.5 text-center">
                {allMatched ? t('일치') : t('불일치')}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {allMatched && (
        <p className="mt-3 text-xs text-emerald-700 dark:text-emerald-400">
          ✅ {t('12/31 재무상태표와 1/1 차기 기초 잔액이 1원 단위까지 일치합니다.')}
        </p>
      )}
    </div>
  );
}

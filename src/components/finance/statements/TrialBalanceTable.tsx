import React from 'react';
import { TrialBalanceRow, TrialBalanceTotals } from '@/lib/finance/statements';

interface TrialBalanceTableProps {
  rows: TrialBalanceRow[];
  totals: TrialBalanceTotals;
  balanced: boolean;
  t: (key: string) => string;
}

export function TrialBalanceTable({ rows, totals, balanced, t }: TrialBalanceTableProps) {
  const fmt = (n: number) => `${new Intl.NumberFormat('ko-KR').format(Number(n || 0))} 원`;

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 shadow-sm">
      <table className="w-full text-left text-sm text-gray-700 dark:text-gray-200 border-collapse">
        <thead className="bg-gray-50 dark:bg-neutral-800/80 text-xs font-semibold text-gray-500 dark:text-neutral-400 uppercase border-b border-gray-200 dark:border-neutral-800">
          <tr>
            <th scope="col" className="px-4 py-3 text-center w-24">{t('계정코드')}</th>
            <th scope="col" className="px-4 py-3">{t('계정명')}</th>
            <th scope="col" className="px-3 py-3 text-center w-20">{t('구분')}</th>
            <th scope="col" className="px-4 py-3 text-right">{t('이월 차변')}</th>
            <th scope="col" className="px-4 py-3 text-right">{t('이월 대변')}</th>
            <th scope="col" className="px-4 py-3 text-right">{t('당기 차변')}</th>
            <th scope="col" className="px-4 py-3 text-right">{t('당기 대변')}</th>
            <th scope="col" className="px-4 py-3 text-right">{t('잔액')}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-mono text-xs">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={8} className="px-4 py-8 text-center text-sm font-sans text-gray-400">
                {t('내역이 없습니다')}
              </td>
            </tr>
          ) : (
            rows.map((row) => (
              <tr key={row.code} className="hover:bg-gray-50/70 dark:hover:bg-neutral-800/40 transition">
                <td className="px-4 py-2.5 text-center font-semibold text-gray-500 dark:text-neutral-400">{row.code}</td>
                <td className="px-4 py-2.5 font-sans font-medium text-gray-900 dark:text-white">{row.name}</td>
                <td className="px-3 py-2.5 text-center font-sans text-xs text-gray-500">
                  <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-neutral-300">
                    {row.category}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-right text-gray-600 dark:text-neutral-300">{fmt(row.openingDebit)}</td>
                <td className="px-4 py-2.5 text-right text-gray-600 dark:text-neutral-300">{fmt(row.openingCredit)}</td>
                <td className="px-4 py-2.5 text-right font-medium text-blue-600 dark:text-blue-400">{fmt(row.periodDebit)}</td>
                <td className="px-4 py-2.5 text-right font-medium text-rose-600 dark:text-rose-400">{fmt(row.periodCredit)}</td>
                <td className="px-4 py-2.5 text-right font-semibold text-gray-900 dark:text-white">{fmt(row.closingBalance)}</td>
              </tr>
            ))
          )}
        </tbody>
        <tfoot className="bg-gray-50 dark:bg-neutral-800/90 font-mono text-xs font-semibold border-t-2 border-gray-300 dark:border-neutral-700">
          <tr>
            <td colSpan={3} className="px-4 py-3 text-center font-sans">
              <div className="flex items-center justify-center gap-2">
                <span>{t('합계')}</span>
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full font-sans ${
                    balanced
                      ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                      : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
                  }`}
                >
                  {balanced ? t('차대 일치') : t('차대 불일치')}
                </span>
              </div>
            </td>
            <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-200">{fmt(totals.openingDebit)}</td>
            <td className="px-4 py-3 text-right text-gray-700 dark:text-gray-200">{fmt(totals.openingCredit)}</td>
            <td className="px-4 py-3 text-right text-blue-600 dark:text-blue-400">{fmt(totals.periodDebit)}</td>
            <td className="px-4 py-3 text-right text-rose-600 dark:text-rose-400">{fmt(totals.periodCredit)}</td>
            <td className="px-4 py-3 text-right text-gray-900 dark:text-white">
              {fmt(totals.closingDebit - totals.closingCredit)}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

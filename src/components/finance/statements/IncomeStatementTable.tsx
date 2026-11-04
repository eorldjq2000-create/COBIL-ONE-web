import React from 'react';
import { IncomeStatementResult } from '@/lib/finance/statements';

interface IncomeStatementTableProps {
  data: IncomeStatementResult;
  t: (key: string) => string;
}

export function IncomeStatementTable({ data, t }: IncomeStatementTableProps) {
  const fmt = (n: number) => `${new Intl.NumberFormat('ko-KR').format(Number(n || 0))} 원`;
  const isNetProfit = data.netIncome >= 0;

  return (
    <div className="space-y-6">
      {/* 1. 수익 부문 */}
      <div className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-sm">
        <div className="bg-emerald-50/60 dark:bg-emerald-950/30 px-5 py-3 border-b border-emerald-100 dark:border-emerald-900/40">
          <h3 className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">{t('수익')}</h3>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm text-gray-700 dark:text-gray-200">
          <thead className="bg-gray-50 dark:bg-neutral-800/80 text-xs font-semibold text-gray-500 uppercase border-b border-gray-200 dark:border-neutral-800">
            <tr>
              <th scope="col" className="px-5 py-2.5 w-28 text-center">{t('계정코드')}</th>
              <th scope="col" className="px-5 py-2.5">{t('계정명')}</th>
              <th scope="col" className="px-5 py-2.5 text-right w-48">{t('금액')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-mono text-xs">
            {data.revenues.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-5 py-6 text-center text-sm font-sans text-gray-400">
                  {t('내역이 없습니다')}
                </td>
              </tr>
            ) : (
              data.revenues.map((item) => (
                <tr key={item.code} className="hover:bg-gray-50/70 dark:hover:bg-neutral-800/40 transition">
                  <td className="px-5 py-2.5 text-center font-semibold text-gray-500 dark:text-neutral-400">{item.code}</td>
                  <td className="px-5 py-2.5 font-sans font-medium text-gray-900 dark:text-white">{item.name}</td>
                  <td className="px-5 py-2.5 text-right font-medium text-emerald-600 dark:text-emerald-400">{fmt(item.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot className="bg-emerald-50/40 dark:bg-emerald-950/20 font-semibold border-t border-emerald-100 dark:border-emerald-900/30">
            <tr>
              <td colSpan={2} className="px-5 py-3 text-right text-xs font-sans text-emerald-900 dark:text-emerald-300">
                {t('수익 총계')}
              </td>
              <td className="px-5 py-3 text-right font-mono text-sm text-emerald-700 dark:text-emerald-400">
                {fmt(data.totalRevenue)}
              </td>
            </tr>
          </tfoot>
        </table></div>
      </div>

      {/* 2. 비용 부문 */}
      <div className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-sm">
        <div className="bg-rose-50/60 dark:bg-rose-950/30 px-5 py-3 border-b border-rose-100 dark:border-rose-900/40">
          <h3 className="text-sm font-semibold text-rose-800 dark:text-rose-300">{t('비용')}</h3>
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm text-gray-700 dark:text-gray-200">
          <thead className="bg-gray-50 dark:bg-neutral-800/80 text-xs font-semibold text-gray-500 uppercase border-b border-gray-200 dark:border-neutral-800">
            <tr>
              <th scope="col" className="px-5 py-2.5 w-28 text-center">{t('계정코드')}</th>
              <th scope="col" className="px-5 py-2.5">{t('계정명')}</th>
              <th scope="col" className="px-5 py-2.5 text-right w-48">{t('금액')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-mono text-xs">
            {data.expenses.length === 0 ? (
              <tr>
                <td colSpan={3} className="px-5 py-6 text-center text-sm font-sans text-gray-400">
                  {t('내역이 없습니다')}
                </td>
              </tr>
            ) : (
              data.expenses.map((item) => (
                <tr key={item.code} className="hover:bg-gray-50/70 dark:hover:bg-neutral-800/40 transition">
                  <td className="px-5 py-2.5 text-center font-semibold text-gray-500 dark:text-neutral-400">{item.code}</td>
                  <td className="px-5 py-2.5 font-sans font-medium text-gray-900 dark:text-white">{item.name}</td>
                  <td className="px-5 py-2.5 text-right font-medium text-rose-600 dark:text-rose-400">{fmt(item.amount)}</td>
                </tr>
              ))
            )}
          </tbody>
          <tfoot className="bg-rose-50/40 dark:bg-rose-950/20 font-semibold border-t border-rose-100 dark:border-rose-900/30">
            <tr>
              <td colSpan={2} className="px-5 py-3 text-right text-xs font-sans text-rose-900 dark:text-rose-300">
                {t('비용 총계')}
              </td>
              <td className="px-5 py-3 text-right font-mono text-sm text-rose-700 dark:text-rose-400">
                {fmt(data.totalExpense)}
              </td>
            </tr>
          </tfoot>
        </table></div>
      </div>

      {/* 3. 당기순이익 카드 */}
      <div
        className={`rounded-xl border p-5 flex items-center justify-between shadow-sm ${
          isNetProfit
            ? 'bg-blue-50/70 border-blue-200 dark:bg-blue-950/30 dark:border-blue-900/40 text-blue-900 dark:text-blue-200'
            : 'bg-rose-50/70 border-rose-200 dark:bg-rose-950/30 dark:border-rose-900/40 text-rose-900 dark:text-rose-200'
        }`}
      >
        <div>
          <h4 className="text-base font-bold">{isNetProfit ? t('당기순이익') : t('당기순손실')}</h4>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            {t('수익 총계')} ({fmt(data.totalRevenue)}) - {t('비용 총계')} ({fmt(data.totalExpense)})
          </p>
        </div>
        <div className="text-2xl font-bold font-mono tracking-tight">{fmt(data.netIncome)}</div>
      </div>
    </div>
  );
}

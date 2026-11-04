import React from 'react';
import { BalanceSheetResult } from '@/lib/finance/statements';

interface BalanceSheetTableProps {
  data: BalanceSheetResult;
  t: (key: string) => string;
}

export function BalanceSheetTable({ data, t }: BalanceSheetTableProps) {
  const fmt = (n: number) => `${new Intl.NumberFormat('ko-KR').format(Number(n || 0))} 원`;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* 1. 자산 부문 */}
        <div className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-sm">
          <div className="bg-blue-50/60 dark:bg-blue-950/30 px-5 py-3 border-b border-blue-100 dark:border-blue-900/40">
            <h3 className="text-sm font-semibold text-blue-800 dark:text-blue-300">{t('자산')}</h3>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-left text-sm text-gray-700 dark:text-gray-200">
            <thead className="bg-gray-50 dark:bg-neutral-800/80 text-xs font-semibold text-gray-500 uppercase border-b border-gray-200 dark:border-neutral-800">
              <tr>
                <th scope="col" className="px-4 py-2.5 w-24 text-center">{t('계정코드')}</th>
                <th scope="col" className="px-4 py-2.5">{t('계정명')}</th>
                <th scope="col" className="px-4 py-2.5 text-right w-40">{t('금액')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-mono text-xs">
              {data.assets.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-4 py-6 text-center text-sm font-sans text-gray-400">
                    {t('내역이 없습니다')}
                  </td>
                </tr>
              ) : (
                data.assets.map((item) => (
                  <tr key={item.code} className="hover:bg-gray-50/70 dark:hover:bg-neutral-800/40 transition">
                    <td className="px-4 py-2.5 text-center font-semibold text-gray-500 dark:text-neutral-400">{item.code}</td>
                    <td className="px-4 py-2.5 font-sans font-medium text-gray-900 dark:text-white">{item.name}</td>
                    <td
                      className={`px-4 py-2.5 text-right font-medium ${
                        item.amount < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-blue-600 dark:text-blue-400'
                      }`}
                    >
                      {fmt(item.amount)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot className="bg-blue-50/40 dark:bg-blue-950/20 font-semibold border-t border-blue-100 dark:border-blue-900/30">
              <tr>
                <td colSpan={2} className="px-4 py-3 text-right text-xs font-sans text-blue-900 dark:text-blue-300">
                  {t('자산 총계')}
                </td>
                <td className="px-4 py-3 text-right font-mono text-sm text-blue-700 dark:text-blue-400">
                  {fmt(data.totalAssets)}
                </td>
              </tr>
            </tfoot>
          </table></div>
        </div>

        {/* 2. 부채 및 자본 부문 */}
        <div className="space-y-6">
          {/* 부채 */}
          <div className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-sm">
            <div className="bg-rose-50/60 dark:bg-rose-950/30 px-5 py-3 border-b border-rose-100 dark:border-rose-900/40">
              <h3 className="text-sm font-semibold text-rose-800 dark:text-rose-300">{t('부채')}</h3>
            </div>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm text-gray-700 dark:text-gray-200">
              <thead className="bg-gray-50 dark:bg-neutral-800/80 text-xs font-semibold text-gray-500 uppercase border-b border-gray-200 dark:border-neutral-800">
                <tr>
                  <th scope="col" className="px-4 py-2.5 w-24 text-center">{t('계정코드')}</th>
                  <th scope="col" className="px-4 py-2.5">{t('계정명')}</th>
                  <th scope="col" className="px-4 py-2.5 text-right w-40">{t('금액')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-mono text-xs">
                {data.liabilities.length === 0 ? (
                  <tr>
                    <td colSpan={3} className="px-4 py-4 text-center text-sm font-sans text-gray-400">
                      {t('내역이 없습니다')}
                    </td>
                  </tr>
                ) : (
                  data.liabilities.map((item) => (
                    <tr key={item.code} className="hover:bg-gray-50/70 dark:hover:bg-neutral-800/40 transition">
                      <td className="px-4 py-2.5 text-center font-semibold text-gray-500 dark:text-neutral-400">{item.code}</td>
                      <td className="px-4 py-2.5 font-sans font-medium text-gray-900 dark:text-white">{item.name}</td>
                      <td className="px-4 py-2.5 text-right font-medium text-rose-600 dark:text-rose-400">{fmt(item.amount)}</td>
                    </tr>
                  ))
                )}
              </tbody>
              <tfoot className="bg-rose-50/40 dark:bg-rose-950/20 font-semibold border-t border-rose-100 dark:border-rose-900/30">
                <tr>
                  <td colSpan={2} className="px-4 py-2.5 text-right text-xs font-sans text-rose-900 dark:text-rose-300">
                    {t('부채 총계')}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-sm text-rose-700 dark:text-rose-400">
                    {fmt(data.totalLiabilities)}
                  </td>
                </tr>
              </tfoot>
            </table></div>
          </div>

          {/* 자본 */}
          <div className="rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden shadow-sm">
            <div className="bg-purple-50/60 dark:bg-purple-950/30 px-5 py-3 border-b border-purple-100 dark:border-purple-900/40">
              <h3 className="text-sm font-semibold text-purple-800 dark:text-purple-300">{t('자본')}</h3>
            </div>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm text-gray-700 dark:text-gray-200">
              <thead className="bg-gray-50 dark:bg-neutral-800/80 text-xs font-semibold text-gray-500 uppercase border-b border-gray-200 dark:border-neutral-800">
                <tr>
                  <th scope="col" className="px-4 py-2.5 w-24 text-center">{t('계정코드')}</th>
                  <th scope="col" className="px-4 py-2.5">{t('계정명')}</th>
                  <th scope="col" className="px-4 py-2.5 text-right w-40">{t('금액')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-mono text-xs">
                {data.equity.map((item) => (
                  <tr key={item.code} className="hover:bg-gray-50/70 dark:hover:bg-neutral-800/40 transition">
                    <td className="px-4 py-2.5 text-center font-semibold text-gray-500 dark:text-neutral-400">{item.code}</td>
                    <td className="px-4 py-2.5 font-sans font-medium text-gray-900 dark:text-white">{item.name}</td>
                    <td className="px-4 py-2.5 text-right font-medium text-purple-600 dark:text-purple-400">{fmt(item.amount)}</td>
                  </tr>
                ))}
                {/* 누적 순이익(미처분) */}
                <tr className="bg-purple-50/30 dark:bg-purple-950/10 font-medium">
                  <td className="px-4 py-2.5 text-center font-semibold text-purple-500">RE</td>
                  <td className="px-4 py-2.5 font-sans text-purple-900 dark:text-purple-200">{t('당기순이익(미처분)')}</td>
                  <td className="px-4 py-2.5 text-right font-medium text-purple-700 dark:text-purple-300">
                    {fmt(data.retainedEarnings)}
                  </td>
                </tr>
              </tbody>
              <tfoot className="bg-purple-50/40 dark:bg-purple-950/20 font-semibold border-t border-purple-100 dark:border-purple-900/30">
                <tr>
                  <td colSpan={2} className="px-4 py-2.5 text-right text-xs font-sans text-purple-900 dark:text-purple-300">
                    {t('자본 총계')}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-sm text-purple-700 dark:text-purple-400">
                    {fmt(data.totalEquity)}
                  </td>
                </tr>
              </tfoot>
            </table></div>
          </div>
        </div>
      </div>

      {/* 부채 및 자본 총계 비교 바 */}
      <div className="rounded-xl border border-gray-200 dark:border-neutral-800 p-5 bg-white dark:bg-neutral-900 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span
            className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
              data.balanced
                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                : 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
            }`}
          >
            {data.balanced ? t('차대 일치') : t('차대 불일치')}
          </span>
          <span className="text-xs text-neutral-500 dark:text-neutral-400">
            {t('자산 총계')} = {fmt(data.totalAssets)}
          </span>
        </div>
        <div className="text-right">
          <span className="text-xs text-neutral-500 dark:text-neutral-400 block">{t('부채 및 자본 총계')}</span>
          <span className="text-lg font-bold font-mono text-gray-900 dark:text-white">
            {fmt(data.totalLiabilitiesAndEquity)}
          </span>
        </div>
      </div>
    </div>
  );
}

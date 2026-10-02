"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useMovingAverageValuation } from '@/hooks/inventory/useMovingAverageValuation';
import { TrendingUp, ChevronDown, ChevronUp, RefreshCw, Loader2, PackageCheck } from 'lucide-react';

const fmt = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

export default function MovingAverageValuation() {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const { data, loading, error, hasFetched, fetchValuation } = useMovingAverageValuation();

  const handleToggle = () => {
    const nextState = !isOpen;
    setIsOpen(nextState);
    if (nextState && !hasFetched && !loading) {
      fetchValuation();
    }
  };

  const sortedItems = (data?.items || []).slice().sort((a, b) => b.valuation_amount - a.valuation_amount);
  const displayItems = sortedItems.slice(0, 100);
  const remainingCount = Math.max(0, sortedItems.length - 100);

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 overflow-hidden shadow-xs">
      <div
        role="button"
        tabIndex={0}
        onClick={handleToggle}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleToggle(); }}
        className="p-4 sm:p-5 flex items-center justify-between cursor-pointer hover:bg-neutral-50/50 dark:hover:bg-neutral-800/40 transition select-none"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold text-neutral-900 dark:text-white">
                {t('이동평균 재고 평가')}
              </h2>
              {data && (
                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
                  {fmt(data.totalValuation)} {t('원')}
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t('입출고 이동평균단가 기준 재고 평가액 집계 (펼쳐서 조회)')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isOpen && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                fetchValuation();
              }}
              disabled={loading}
              className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 hover:text-neutral-900 transition"
              title={t('새로고침')}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          )}
          {isOpen ? <ChevronUp className="w-5 h-5 text-neutral-400" /> : <ChevronDown className="w-5 h-5 text-neutral-400" />}
        </div>
      </div>

      {isOpen && (
        <div className="p-4 sm:p-6 border-t border-neutral-100 dark:border-neutral-800 space-y-4">
          {loading && !data && (
            <div className="p-8 flex items-center justify-center gap-2 text-neutral-500 text-xs">
              <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
              <span>{t('이동평균 재고 평가액을 계산하는 중입니다...')}</span>
            </div>
          )}

          {error && (
            <div className="p-4 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}

          {data && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-100 dark:border-neutral-800">
                  <span className="text-xs text-neutral-500">{t('총 재고 평가액')}</span>
                  <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                    {fmt(data.totalValuation)} {t('원')}
                  </p>
                </div>
                <div className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-100 dark:border-neutral-800">
                  <span className="text-xs text-neutral-500">{t('평가 대상 품목 수')}</span>
                  <p className="text-2xl font-bold text-neutral-900 dark:text-white mt-1">
                    {fmt(sortedItems.length)} {t('개')}
                  </p>
                </div>
              </div>

              {sortedItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-neutral-400 flex flex-col items-center gap-2">
                  <PackageCheck className="w-8 h-8 text-neutral-300" />
                  <span>{t('등록된 재고 품목이 없습니다.')}</span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="overflow-x-auto border border-neutral-200 dark:border-neutral-800 rounded-xl">
                    <table className="w-full text-xs text-left">
                      <thead className={
                        "bg-neutral-50 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 " +
                        "font-semibold border-b border-neutral-200 dark:border-neutral-800"
                      }>
                        <tr>
                          <th className="py-2.5 px-3">{t('품목')}</th>
                          <th className="py-2.5 px-3 text-right">{t('수량')}</th>
                          <th className="py-2.5 px-3 text-right">{t('이동평균 단가')}</th>
                          <th className="py-2.5 px-3 text-right">{t('평가액')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                        {displayItems.map((item) => (
                          <tr key={item.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/40">
                            <td className="py-2 px-3 font-medium text-neutral-900 dark:text-white">{item.name}</td>
                            <td className="py-2 px-3 text-right text-neutral-600 dark:text-neutral-300">
                              {fmt(item.quantity)}
                            </td>
                            <td className="py-2 px-3 text-right text-neutral-600 dark:text-neutral-300">
                              {fmt(item.moving_average_cost)} {t('원')}
                            </td>
                            <td className="py-2 px-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                              {fmt(item.valuation_amount)} {t('원')}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {remainingCount > 0 && (
                    <p className="text-xs text-neutral-500 text-center py-1.5">
                      {t('외')} {fmt(remainingCount)}{t('건의 품목이 더 있습니다.')}
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

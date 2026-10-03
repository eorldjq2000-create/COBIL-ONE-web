"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { BookOpen, AlertCircle, ChevronDown } from 'lucide-react';
import type { LedgerDetailItem } from '@/services/finance/ledgerQuery';

interface LedgerDetailTableProps {
  clientName: string;
  openingBalance: number;
  items: LedgerDetailItem[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
}

export function LedgerDetailTable({
  clientName,
  openingBalance,
  items,
  loading,
  hasMore,
  loadingMore,
  onLoadMore,
}: LedgerDetailTableProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-3">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-indigo-500" />
          <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
            {clientName ? `${clientName} ${t('원장 상세 내역')}` : t('거래처를 선택해주세요')}
          </h3>
        </div>
        {clientName && (
          <div className="text-xs font-mono bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-xl flex items-center gap-2">
            <span className="text-neutral-500 font-sans">{t('기초 이월 잔액')}:</span>
            <span className="font-bold text-neutral-900 dark:text-white">{formatCurrency(openingBalance)}</span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-2 py-4">
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
        </div>
      ) : !clientName ? (
        <div
          className={`p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl
            border border-dashed border-neutral-300 dark:border-neutral-800 space-y-2`}
        >
          <BookOpen className="w-8 h-8 text-neutral-400 mx-auto" />
          <p className="text-xs font-bold text-neutral-500">{t('상세 거래 내역을 확인할 거래처를 위 목록에서 선택하세요.')}</p>
        </div>
      ) : items.length === 0 ? (
        <div
          className={`p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl
            border border-dashed border-neutral-300 dark:border-neutral-800 space-y-2`}
        >
          <AlertCircle className="w-8 h-8 text-neutral-400 mx-auto" />
          <p className="text-xs font-bold text-neutral-500">{t('해당 거래처의 원장 거래 내역이 없습니다.')}</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
                <tr className="text-neutral-400 font-extrabold uppercase">
                  <th className="py-2.5 px-3 text-center">{t('거래일자')}</th>
                  <th className="py-2.5 px-3">{t('구분 / 유형')}</th>
                  <th className="py-2.5 px-3">{t('적요')}</th>
                  <th className="py-2.5 px-3 text-right">{t('거래 금액')}</th>
                  <th className="py-2.5 px-3 text-right">{t('미반제 잔액')}</th>
                  <th className="py-2.5 px-3 text-right">{t('누적 잔액')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                {items.map(row => {
                  const isPositive = row.amount > 0;
                  return (
                    <tr key={row.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-3 px-3 text-center text-neutral-600 dark:text-neutral-300">
                        {row.occurred_at || '-'}
                      </td>
                      <td className="py-3 px-3 font-bold font-sans">
                        <span className={`px-2 py-0.5 rounded-lg text-[11px] ${
                          isPositive
                            ? 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                            : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}>
                          {row.type}{row.ref_type ? ` (${row.ref_type})` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-neutral-700 dark:text-neutral-300 font-sans max-w-[200px] truncate">
                        {row.memo || '-'}
                      </td>
                      <td className={`py-3 px-3 text-right font-bold ${
                        isPositive ? 'text-blue-600' : 'text-emerald-600'
                      }`}>
                        {isPositive ? `+${formatCurrency(row.amount)}` : formatCurrency(row.amount)}
                      </td>
                      <td className="py-3 px-3 text-right text-neutral-600 dark:text-neutral-400">
                        {formatCurrency(row.remaining)}
                      </td>
                      <td className="py-3 px-3 text-right font-black text-neutral-900 dark:text-white">
                        {formatCurrency(row.cumulative_balance)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {hasMore && (
            <div className="text-center pt-2">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMore}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold
                  text-neutral-700 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800
                  hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl transition disabled:opacity-50`}
              >
                <ChevronDown className="w-4 h-4" />
                {loadingMore ? t('불러오는 중...') : t('더 보기')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

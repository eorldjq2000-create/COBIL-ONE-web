"use client";

import React, { useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Clock, AlertCircle } from 'lucide-react';
import { useLedgerAllocations } from '@/hooks/finance/useLedgerAllocations';
import type { LedgerSide } from '@/services/finance/ledgerQuery';

interface LedgerAgingTableProps {
  side: LedgerSide;
  onSelectClient?: (clientId: string) => void;
}

export function LedgerAgingTable({ side, onSelectClient }: LedgerAgingTableProps) {
  const { t, formatCurrency } = useLanguage();
  const { agingData, loadingAging, fetchAging } = useLedgerAllocations();

  useEffect(() => {
    fetchAging(side);
  }, [side, fetchAging]);

  const totals = agingData?.bucket_totals;

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-3">
        <div className="flex items-center gap-2">
          <Clock className="w-5 h-5 text-indigo-500" />
          <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
            {side === 'AR' ? t('매출 채권 연령 분석 (원장 기준)') : t('매입 채무 연령 분석 (원장 기준)')}
          </h3>
        </div>
        <span className="text-xs text-neutral-400">
          {t('기준일')}: {agingData?.as_of_date || '-'}
        </span>
      </div>

      {totals && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-neutral-50 dark:bg-neutral-800/60 p-3 rounded-xl">
            <div className="text-[11px] text-neutral-500 font-bold">{t('기한 내')}</div>
            <div className="text-sm font-extrabold font-mono text-neutral-900 dark:text-white mt-1">
              {formatCurrency(totals.CURRENT)}
            </div>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-800/60 p-3 rounded-xl">
            <div className="text-[11px] text-neutral-500 font-bold">{t('1~30일')}</div>
            <div className="text-sm font-extrabold font-mono text-blue-600 mt-1">
              {formatCurrency(totals['1_30'])}
            </div>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-800/60 p-3 rounded-xl">
            <div className="text-[11px] text-neutral-500 font-bold">{t('31~60일')}</div>
            <div className="text-sm font-extrabold font-mono text-amber-600 mt-1">
              {formatCurrency(totals['31_60'])}
            </div>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-800/60 p-3 rounded-xl">
            <div className="text-[11px] text-neutral-500 font-bold">{t('61~90일')}</div>
            <div className="text-sm font-extrabold font-mono text-orange-600 mt-1">
              {formatCurrency(totals['61_90'])}
            </div>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-800/60 p-3 rounded-xl">
            <div className="text-[11px] text-neutral-500 font-bold">{t('90일 초과')}</div>
            <div className="text-sm font-extrabold font-mono text-rose-600 mt-1">
              {formatCurrency(totals.OVER_90)}
            </div>
          </div>
          <div className="bg-neutral-50 dark:bg-neutral-800/60 p-3 rounded-xl">
            <div className="text-[11px] text-neutral-500 font-bold">
              {side === 'AR' ? t('미반제 수금') : t('미반제 지급')}
            </div>
            <div className="text-sm font-extrabold font-mono text-emerald-600 mt-1">
              {formatCurrency(agingData?.total_unapplied_credit || 0)}
            </div>
          </div>
        </div>
      )}

      {loadingAging ? (
        <div className="space-y-2 py-4">
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
          <div className="h-10 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" />
        </div>
      ) : !agingData || agingData.clients.length === 0 ? (
        <div
          className={`p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl
            border border-dashed border-neutral-300 dark:border-neutral-800 space-y-2`}
        >
          <AlertCircle className="w-8 h-8 text-neutral-400 mx-auto" />
          <p className="text-xs font-bold text-neutral-500">{t('연령 분석 데이터가 없습니다.')}</p>
        </div>
      ) : (
        <div className="overflow-x-auto max-h-[460px] overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
              <tr className="text-neutral-400 font-extrabold uppercase">
                <th className="py-2.5 px-3">{t('거래처')}</th>
                <th className="py-2.5 px-3 text-right">{t('기한 내')}</th>
                <th className="py-2.5 px-3 text-right">{t('1~30일')}</th>
                <th className="py-2.5 px-3 text-right">{t('31~60일')}</th>
                <th className="py-2.5 px-3 text-right">{t('61~90일')}</th>
                <th className="py-2.5 px-3 text-right">{t('90일 초과')}</th>
                <th className="py-2.5 px-3 text-right">
                  {side === 'AR' ? t('미반제 수금') : t('미반제 지급')}
                </th>
                <th className="py-2.5 px-3 text-right">{t('순 잔액')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
              {agingData.clients.map(c => (
                <tr
                  key={c.client_id}
                  onClick={() => onSelectClient?.(c.client_id)}
                  className={`hover:bg-neutral-50 dark:hover:bg-neutral-800/60 ${
                    onSelectClient ? 'cursor-pointer' : ''
                  }`}
                >
                  <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white font-sans">
                    {c.client_name}
                  </td>
                  <td className="py-3 px-3 text-right text-neutral-600 dark:text-neutral-300">
                    {formatCurrency(c.buckets.CURRENT)}
                  </td>
                  <td className="py-3 px-3 text-right text-blue-600">
                    {formatCurrency(c.buckets['1_30'])}
                  </td>
                  <td className="py-3 px-3 text-right text-amber-600">
                    {formatCurrency(c.buckets['31_60'])}
                  </td>
                  <td className="py-3 px-3 text-right text-orange-600">
                    {formatCurrency(c.buckets['61_90'])}
                  </td>
                  <td className="py-3 px-3 text-right text-rose-600 font-bold">
                    {formatCurrency(c.buckets.OVER_90)}
                  </td>
                  <td className="py-3 px-3 text-right text-emerald-600 font-bold">
                    {formatCurrency(c.unapplied_credit)}
                  </td>
                  <td className="py-3 px-3 text-right font-black text-neutral-900 dark:text-white">
                    {formatCurrency(c.net_balance)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

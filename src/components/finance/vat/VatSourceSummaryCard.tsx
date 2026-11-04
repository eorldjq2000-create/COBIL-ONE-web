'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Layers } from 'lucide-react';
import type { VatQuarterSummaryResult } from '@/services/finance/vat/vatSummaryService';

interface VatSourceSummaryCardProps {
  quarter: string;
}

export function VatSourceSummaryCard({ quarter }: VatSourceSummaryCardProps) {
  const { t } = useLanguage();
  const [summary, setSummary] = useState<VatQuarterSummaryResult | null>(null);
  const [loading, setLoading] = useState(false);

  const fetchSummary = useCallback(async () => {
    if (!quarter) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/finance/vat/summary?quarter=${encodeURIComponent(quarter)}`);
      if (res.ok) {
        const data = await res.json();
        setSummary(data);
      } else {
        setSummary(null);
      }
    } catch {
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [quarter]);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const numFmt = new Intl.NumberFormat('ko-KR');

  const rows = [
    {
      label: t('매출 세금계산서'),
      source: t('홈택스'),
      stats: summary?.bySource?.POPBILL_HOMETAX,
      isSales: true,
    },
    {
      label: t('매출 엑셀 합계표'),
      source: t('엑셀'),
      stats: summary?.bySource?.EXCEL,
      isSales: true,
    },
    {
      label: t('매입 세금계산서'),
      source: t('홈택스'),
      stats: summary?.bySource?.POPBILL_HOMETAX,
      isSales: false,
    },
    {
      label: t('매입 엑셀 합계표'),
      source: t('엑셀'),
      stats: summary?.bySource?.EXCEL,
      isSales: false,
    },
    {
      label: t('매입 카드'),
      source: t('카드'),
      stats: summary?.bySource?.CARD,
      isSales: false,
    },
  ];

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-3">
      <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
        <div className="flex items-center gap-2">
          <Layers className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-sm font-bold text-neutral-900 dark:text-white">{t('출처별 부가세 자료 합계')} ({quarter})</h2>
        </div>
      </div>

      {loading ? (
        <div className="p-4 text-center text-xs text-neutral-400">{t('출처별 합계 집계 중...')}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-neutral-100 dark:border-neutral-800 text-neutral-500">
                <th className="py-2 font-semibold">{t('항목')}</th>
                <th className="py-2 font-semibold">{t('출처')}</th>
                <th className="py-2 font-semibold text-right">{t('건수')}</th>
                <th className="py-2 font-semibold text-right">{t('공급가액')}</th>
                <th className="py-2 font-semibold text-right">{t('세액')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {rows.map((r, idx) => {
                const count = r.isSales ? (r.stats?.salesCount ?? 0) : (r.stats?.purchaseCount ?? 0);
                const supply = r.isSales ? (r.stats?.salesSupply ?? 0) : (r.stats?.purchaseSupply ?? 0);
                const vat = r.isSales ? (r.stats?.salesVat ?? 0) : (r.stats?.purchaseVat ?? 0);

                return (
                  <tr key={idx} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                    <td className="py-2.5 font-medium text-neutral-800 dark:text-neutral-200">{r.label}</td>
                    <td className="py-2.5 text-neutral-500">{r.source}</td>
                    <td className="py-2.5 text-right font-medium">{numFmt.format(count)}{t('건')}</td>
                    <td className="py-2.5 text-right font-semibold text-neutral-900 dark:text-white">
                      {numFmt.format(supply)} {t('원')}
                    </td>
                    <td className="py-2.5 text-right font-semibold text-neutral-700 dark:text-neutral-300">
                      {numFmt.format(vat)} {t('원')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {summary?.totals && (
              <tfoot>
                <tr className="border-t-2 border-neutral-200 dark:border-neutral-700 font-bold">
                  <td colSpan={3} className="py-2.5 text-neutral-900 dark:text-white">{t('예상 차감 납부세액')}</td>
                  <td colSpan={2} className="py-2.5 text-right text-emerald-600 dark:text-emerald-400 font-black">
                    {numFmt.format(summary.totals.netVatPayable)} {t('원')}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </div>
  );
}

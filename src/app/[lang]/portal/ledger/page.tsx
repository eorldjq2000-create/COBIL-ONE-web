'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { fetchPortalLedger } from '@/lib/portal/client/portalApi';
import type { PortalLedgerResponse } from '@/lib/portal/client/types';
import { BookOpen, Calendar, Search, Loader2 } from 'lucide-react';

function getDefaultDates() {
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  const fromDate = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
  const from = fromDate.toISOString().slice(0, 10);
  return { from, to };
}

export default function PortalLedgerPage() {
  const { t } = useLanguage();

  const [dateRange, setDateRange] = useState(getDefaultDates);
  const [data, setData] = useState<PortalLedgerResponse | null>(null);
  const [loading, setLoading] = useState(true);

  const loadLedger = useCallback(async (from: string, to: string) => {
    setLoading(true);
    try {
      const res = await fetchPortalLedger(from, to);
      setData(res);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLedger(dateRange.from, dateRange.to);
  }, [loadLedger, dateRange.from, dateRange.to]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadLedger(dateRange.from, dateRange.to);
  };

  const getTypeBadge = (type: string) => {
    switch (type) {
      case 'SALE':
        return <span className="text-blue-600 font-semibold">{t('매출')}</span>;
      case 'COLLECTION':
        return <span className="text-emerald-600 font-semibold">{t('수금')}</span>;
      case 'RETURN':
        return <span className="text-rose-600 font-semibold">{t('반품')}</span>;
      default:
        return <span>{type}</span>;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">{t('거래 원장 및 잔액')}</h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('기간별 거래 내역과 미수 잔액을 조회하세요')}</p>
        </div>

        {/* Current Balance Card */}
        <div className="p-3.5 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50 rounded-xl flex items-center justify-between sm:w-64">
          <span className="text-xs font-semibold text-blue-900 dark:text-blue-200">{t('현재 미수 잔액')}</span>
          <span className="text-base font-bold text-blue-700 dark:text-blue-300">
            {data ? Intl.NumberFormat('ko-KR').format(data.balance) : '-'} {t('원')}
          </span>
        </div>
      </div>

      {/* Date Filter Bar */}
      <form onSubmit={handleSearch} className="bg-white dark:bg-neutral-900 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-wrap items-center gap-3 text-xs">
        <div className="flex items-center gap-1.5 text-neutral-500">
          <Calendar className="w-4 h-4" />
          <span className="font-semibold text-neutral-700 dark:text-neutral-300">{t('조회 기간')}</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateRange.from}
            onChange={(e) => setDateRange((prev) => ({ ...prev, from: e.target.value }))}
            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 text-xs"
          />
          <span className="text-neutral-400">~</span>
          <input
            type="date"
            value={dateRange.to}
            onChange={(e) => setDateRange((prev) => ({ ...prev, to: e.target.value }))}
            className="px-2.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 text-neutral-900 dark:text-neutral-100 text-xs"
          />
        </div>
        <button
          type="submit"
          className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium flex items-center gap-1 transition-colors"
        >
          <Search className="w-3.5 h-3.5" />
          <span>{t('조회')}</span>
        </button>
      </form>

      {/* Ledger Table or Disabled Notice */}
      <div className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center text-neutral-400">
            <Loader2 className="w-6 h-6 animate-spin" />
          </div>
        ) : !data?.entries ? (
          <div className="py-16 text-center text-xs text-neutral-400 space-y-2 p-6">
            <BookOpen className="w-8 h-8 mx-auto text-neutral-300" />
            <p className="font-medium text-neutral-600 dark:text-neutral-300">
              {t('거래처 원장 상세 조회가 비활성화되어 있습니다.')}
            </p>
            <p className="text-[11px] text-neutral-400">
              {t('현재 미수 잔액만 표시되며, 상세 거래내역은 판매 회사에 문의하세요.')}
            </p>
          </div>
        ) : data.entries.length === 0 ? (
          <div className="py-16 text-center text-xs text-neutral-400 space-y-2">
            <BookOpen className="w-8 h-8 mx-auto text-neutral-300" />
            <p>{t('해당 기간에 거래 내역이 없습니다.')}</p>
          </div>
        ) : (
          <>
            {data.truncated && (
              <p role="status" className="px-4 py-2 text-xs text-amber-700 dark:text-amber-400">
                {t('최근 500건까지만 표시됩니다. 기간을 좁혀 조회하세요.')}
              </p>
            )}
            <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 dark:bg-neutral-800/60 font-semibold border-b border-neutral-200 dark:border-neutral-800">
                <tr>
                  <th className="py-3 px-4">{t('일자')}</th>
                  <th className="py-3 px-4">{t('구분')}</th>
                  <th className="py-3 px-4">{t('참조번호')}</th>
                  <th className="py-3 px-4 text-right">{t('거래금액')}</th>
                  <th className="py-3 px-4 text-right">{t('잔액')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {data.opening_balance !== undefined && (
                  <tr className="bg-neutral-50/40 dark:bg-neutral-800/20 font-medium">
                    <td className="py-2.5 px-4 text-neutral-500">{dateRange.from}</td>
                    <td className="py-2.5 px-4 text-neutral-600 dark:text-neutral-300">{t('전기이월')}</td>
                    <td className="py-2.5 px-4 text-neutral-400">-</td>
                    <td className="py-2.5 px-4 text-right text-neutral-400">-</td>
                    <td className="py-2.5 px-4 text-right font-bold text-neutral-800 dark:text-neutral-200">
                      {Intl.NumberFormat('ko-KR').format(data.opening_balance)} {t('원')}
                    </td>
                  </tr>
                )}
                {data.entries.map((entry, idx) => (
                  <tr key={idx} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/30">
                    <td className="py-3 px-4 text-neutral-900 dark:text-neutral-100">{entry.date}</td>
                    <td className="py-3 px-4">{getTypeBadge(entry.type)}</td>
                    <td className="py-3 px-4 text-neutral-500 font-mono text-[11px]">{entry.ref_no || '-'}</td>
                    <td className="py-3 px-4 text-right font-semibold">
                      {Intl.NumberFormat('ko-KR').format(entry.amount)} {t('원')}
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-neutral-900 dark:text-neutral-100">
                      {Intl.NumberFormat('ko-KR').format(entry.balance)} {t('원')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      </div>
    </div>
  );
}

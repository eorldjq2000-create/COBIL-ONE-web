"use client";

import React, { useState } from 'react';
import { Download, AlertTriangle, FileText } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useSalesReport } from './useSalesReport';
import { exportSalesReportToExcel } from './salesReportExcel';
import BranchMultiSelect from '@/components/common/BranchMultiSelect';

const numberFormatter = new Intl.NumberFormat('ko-KR');

export default function SalesReportPanel() {
  const { t, formatCurrency } = useLanguage();
  const {
    from, to, data, loading,
    error, errorCode, isForbidden,
    branches, setBranches,
    setThisMonth, setLastMonth, setThisYear,
    handleCustomRange,
  } = useSalesReport();

  const [inputFrom, setInputFrom] = useState(from);
  const [inputTo, setInputTo] = useState(to);

  if (isForbidden) return null;

  const handleApply = (e: React.FormEvent) => {
    e.preventDefault();
    handleCustomRange(inputFrom, inputTo);
  };

  const handleDownloadExcel = async () => {
    if (!data) return;
    await exportSalesReportToExcel({
      from, to, report: data,
      labels: {
        monthSheet: t('월별 매출'), monthHeader: t('년월'), amountHeader: t('매출액'), countHeader: t('수주 건수'),
        clientSheet: t('거래처 상위'), rankHeader: t('순위'), clientNameHeader: t('거래처명'),
        statusSheet: t('상태별 건수'), statusHeader: t('상태'),
      },
    });
  };

  const maxMonthAmount = data?.byMonth?.reduce((max, m) => Math.max(max, m.amount), 0) || 1;

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-base font-bold text-neutral-900 dark:text-white">{t('영업 보고서')}</h2>
          {data?.truncated && (
            <span className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-700 bg-amber-50 dark:bg-amber-950/40 dark:text-amber-300 rounded-lg">
              <AlertTriangle className="w-3.5 h-3.5" />
              {t('5,000건까지만 집계했습니다')} — {t('sales.report.splitHint') || '기간을 나눠 조회하세요'}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => { setThisMonth(); setInputFrom(from); setInputTo(to); }}
              className="px-2.5 py-1 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-white dark:hover:bg-neutral-700 rounded-lg transition"
            >
              {t('이번 달')}
            </button>
            <button
              type="button"
              onClick={() => { setLastMonth(); setInputFrom(from); setInputTo(to); }}
              className="px-2.5 py-1 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-white dark:hover:bg-neutral-700 rounded-lg transition"
            >
              {t('지난 달')}
            </button>
            <button
              type="button"
              onClick={() => { setThisYear(); setInputFrom(from); setInputTo(to); }}
              className="px-2.5 py-1 text-xs font-semibold text-neutral-700 dark:text-neutral-200 hover:bg-white dark:hover:bg-neutral-700 rounded-lg transition"
            >
              {t('올해')}
            </button>
          </div>

          <form onSubmit={handleApply} className="flex items-center gap-1.5">
            <input
              type="date"
              value={inputFrom}
              onChange={(e) => setInputFrom(e.target.value)}
              className="px-2 py-1 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-transparent dark:text-white"
            />
            <span className="text-xs text-neutral-400">~</span>
            <input
              type="date"
              value={inputTo}
              onChange={(e) => setInputTo(e.target.value)}
              className="px-2 py-1 text-xs border border-neutral-300 dark:border-neutral-700 rounded-lg bg-transparent dark:text-white"
            />
            <button
              type="submit"
              className="px-3 py-1 text-xs font-semibold bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-neutral-100 dark:text-neutral-900 rounded-lg transition"
            >
              {t('조회')}
            </button>
          </form>

          <BranchMultiSelect value={branches} onChange={setBranches} />

          <button
            type="button"
            disabled={!data || loading}
            onClick={handleDownloadExcel}
            className="flex items-center gap-1.5 px-3 py-1 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {t('엑셀 다운로드')}
          </button>
        </div>
      </div>

      {loading && <div className="text-center py-8 text-xs font-bold text-neutral-400">{t('조회 중...')}</div>}
      {error && (
        <div className="text-center py-8 text-xs font-bold text-red-500">
          {errorCode === 'RANGE_EXCEEDED'
            ? t('sales.report.rangeExceeded') || '조회 기간은 최대 366일입니다. 기간을 나눠 조회하세요.'
            : t('데이터를 불러오지 못했습니다.')}
        </div>
      )}

      {!loading && !error && data && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {Object.entries(data.statusCounts).map(([status, count]) => (
              <div key={status} className="p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-100 dark:border-neutral-800">
                <p className="text-[11px] font-medium text-neutral-500 truncate">{status}</p>
                <p className="text-sm font-bold text-neutral-900 dark:text-white mt-1">{numberFormatter.format(count)}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-4">
              <h3 className="text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-3">{t('월별 매출')}</h3>
              <div className="space-y-2 max-h-64 overflow-y-auto no-scrollbar">
                {data.byMonth.map((m) => (
                  <div key={m.month} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-neutral-700 dark:text-neutral-300">{m.month}</span>
                      <span className="font-bold text-neutral-900 dark:text-white">
                        {formatCurrency(m.amount)} ({numberFormatter.format(m.count)})
                      </span>
                    </div>
                    <div className="w-full bg-neutral-100 dark:bg-neutral-800 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-indigo-600 h-2 rounded-full transition-all"
                        style={{ width: `${Math.min(100, (m.amount / maxMonthAmount) * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-4">
              <h3 className="text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-3">{t('거래처 상위 20')}</h3>
              <div className="space-y-1.5 max-h-64 overflow-y-auto no-scrollbar">
                {data.topClients.map((client, idx) => (
                  <div key={client.name} className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-neutral-800/40 text-xs">
                    <div className="flex items-center gap-2 truncate">
                      <span className="w-5 text-center font-bold text-neutral-400">{idx + 1}</span>
                      <span className="font-semibold text-neutral-800 dark:text-neutral-200 truncate">{client.name}</span>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="font-bold text-neutral-900 dark:text-white">{formatCurrency(client.amount)}</span>
                      <span className="text-[10px] text-neutral-400 ml-1.5">({numberFormatter.format(client.count)})</span>
                    </div>
                  </div>
                ))}
                {data.topClients.length === 0 && (
                  <p className="text-center py-6 text-xs text-neutral-400">{t('데이터가 없습니다.')}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

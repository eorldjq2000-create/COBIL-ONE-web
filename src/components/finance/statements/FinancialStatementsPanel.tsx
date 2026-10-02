"use client";

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useFinancialStatements } from '@/hooks/finance/useFinancialStatements';
import { exportStatementsExcel } from './exportStatementsExcel';
import { exportElementToPdf } from '@/lib/pdf/exportElementToPdf';
import { TrialBalanceTable } from './TrialBalanceTable';
import { IncomeStatementTable } from './IncomeStatementTable';
import { BalanceSheetTable } from './BalanceSheetTable';
import { MonthlyPnlTable } from './MonthlyPnlTable';
import { MonthlyPnlResult } from '@/lib/finance/monthlyPnl';
import { AlertTriangle, Download, FileSpreadsheet, Search } from 'lucide-react';

type SubTab = 'trial-balance' | 'income-statement' | 'balance-sheet' | 'monthly-pnl';

const inputDateCls = [
  "px-2.5 py-1.5 text-xs bg-gray-50 dark:bg-neutral-800",
  "border border-gray-300 dark:border-neutral-700 rounded-lg",
  "text-gray-700 dark:text-gray-200 focus:outline-none focus:ring-1 focus:ring-blue-500",
].join(" ");

const actionBtnCls = [
  "flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-neutral-800",
  "border border-gray-300 dark:border-neutral-700 text-xs font-medium",
  "text-gray-700 dark:text-gray-200 rounded-lg hover:bg-gray-50",
  "dark:hover:bg-neutral-700 transition disabled:opacity-40",
].join(" ");

const searchBtnCls = [
  "flex items-center gap-1 px-3 py-1.5 bg-blue-600 hover:bg-blue-700",
  "text-white text-xs font-semibold rounded-lg transition disabled:opacity-50",
].join(" ");

const controlBarCls = [
  "flex flex-col sm:flex-row items-stretch sm:items-center",
  "justify-between gap-3 p-4 bg-white dark:bg-neutral-900 rounded-xl",
  "border border-gray-200 dark:border-neutral-800 shadow-sm",
].join(" ");

const alertBoxCls = (color: string) => `flex items-center gap-2 p-3 rounded-xl text-xs border ${color}`;

export function FinancialStatementsPanel() {
  const { t } = useLanguage();
  const { currentUser } = useAuth();
  const [activeTab, setActiveTab] = useState<SubTab>('trial-balance');
  const printRef = useRef<HTMLDivElement>(null);

  const { from, setFrom, to, setTo, data, isLoading, error, refetch } = useFinancialStatements();
  const [monthlyData, setMonthlyData] = useState<MonthlyPnlResult | null>(null);
  const [monthlyLoading, setMonthlyLoading] = useState(false);

  const fetchMonthly = useCallback(async (fromDate = from, toDate = to) => {
    setMonthlyLoading(true);
    try {
      const token = await currentUser?.getIdToken();
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const url = `/api/finance/statements?from=${fromDate}&to=${toDate}&groupBy=month`;
      const res = await fetch(url, { headers });
      if (res.ok) {
        const json = await res.json();
        if (json.monthly) setMonthlyData(json.monthly);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setMonthlyLoading(false);
    }
  }, [currentUser, from, to]);

  useEffect(() => {
    if (activeTab === 'monthly-pnl' && !monthlyData) {
      fetchMonthly(from, to);
    }
  }, [activeTab, monthlyData, fetchMonthly, from, to]);

  const handleSearch = () => {
    refetch(from, to);
    fetchMonthly(from, to);
  };

  const handleExportExcel = async () => {
    if (!data) return;
    await exportStatementsExcel(activeTab, data, from, to, monthlyData);
  };

  const handleExportPdf = async () => {
    if (!printRef.current) return;
    await exportElementToPdf(printRef.current, `재무제표_${activeTab}_${from}_${to}`);
  };

  return (
    <div className="space-y-5">
      {/* 1. 상단 컨트롤 바 */}
      <div className={controlBarCls}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-gray-500">{t('시작일')}</span>
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={inputDateCls} />
          </div>
          <span className="text-gray-400">~</span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-gray-500">{t('종료일')}</span>
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} className={inputDateCls} />
          </div>
          <button
            type="button"
            onClick={handleSearch}
            disabled={isLoading || monthlyLoading}
            className={searchBtnCls}
          >
            <Search className="w-3.5 h-3.5" />
            <span>{isLoading || monthlyLoading ? t('조회 중...') : t('조회')}</span>
          </button>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto">
          <button type="button" onClick={handleExportExcel} disabled={!data || isLoading} className={actionBtnCls}>
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
            <span>{t('엑셀')}</span>
          </button>
          <button type="button" onClick={handleExportPdf} disabled={!data || isLoading} className={actionBtnCls}>
            <Download className="w-3.5 h-3.5 text-rose-600" />
            <span>{t('PDF')}</span>
          </button>
        </div>
      </div>

      {/* 2. 경고 배너 모음 */}
      {data && (!data.trialBalance.balanced || !data.balanceSheet.balanced) && (
        <div className={alertBoxCls("bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-800 dark:text-rose-200")}>
          <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0" />
          <span>{t('차대 불일치 경고')}</span>
        </div>
      )}
      {data && data.warnings.unknownAccounts.length > 0 && (
        <div className={alertBoxCls("bg-amber-50 dark:bg-amber-950/40 border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-200")}>
          <AlertTriangle className="w-4 h-4 text-amber-600 flex-shrink-0" />
          <span>{t('미분류 계정 경고')}: {data.warnings.unknownAccounts.join(', ')}</span>
        </div>
      )}
      {data && data.truncated && (
        <div className={alertBoxCls("bg-blue-50 dark:bg-blue-950/40 border-blue-200 dark:border-blue-900 text-blue-800 dark:text-blue-200")}>
          <AlertTriangle className="w-4 h-4 text-blue-600 flex-shrink-0" />
          <span>{t('데이터 초과 경고')}</span>
        </div>
      )}
      {error && <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs">{error}</div>}

      {/* 3. 하위 탭 전환 */}
      <div className="flex border-b border-gray-200 dark:border-neutral-800 gap-6">
        {[
          { key: 'trial-balance', label: t('시산표') },
          { key: 'income-statement', label: t('손익계산서') },
          { key: 'balance-sheet', label: t('재무상태표') },
          { key: 'monthly-pnl', label: t('월별 손익') },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as SubTab)}
            className={`pb-2.5 text-sm font-semibold border-b-2 transition ${
              activeTab === tab.key
                ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
                : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-neutral-400 dark:hover:text-neutral-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* 4. 내용 영역 */}
      <div ref={printRef} className="p-1 bg-transparent">
        {isLoading && !data ? (
          <div className="p-12 text-center text-sm text-gray-400">{t('조회 중...')}</div>
        ) : !data ? (
          <div className="p-12 text-center text-sm text-gray-400">{t('내역이 없습니다')}</div>
        ) : (
          <>
            {activeTab === 'trial-balance' && (
              <TrialBalanceTable
                rows={data.trialBalance.rows}
                totals={data.trialBalance.totals}
                balanced={data.trialBalance.balanced}
                t={t}
              />
            )}
            {activeTab === 'income-statement' && <IncomeStatementTable data={data.incomeStatement} t={t} />}
            {activeTab === 'balance-sheet' && <BalanceSheetTable data={data.balanceSheet} t={t} />}
            {activeTab === 'monthly-pnl' && <MonthlyPnlTable data={monthlyData} isLoading={monthlyLoading} t={t} />}
          </>
        )}
      </div>
    </div>
  );
}

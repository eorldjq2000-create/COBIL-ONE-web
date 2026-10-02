"use client";

import React, { useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Lock } from "lucide-react";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { hasPermission } from '@/utils/permissions';
import { toKstDateString } from '@/lib/kst';
import { useGeneralLedger } from './ledger/useGeneralLedger';
import { GeneralLedgerFilterBar } from './ledger/GeneralLedgerFilterBar';
import { GeneralLedgerTable } from './ledger/GeneralLedgerTable';
import { FinancialStatementsPanel } from './statements/FinancialStatementsPanel';

export default function GeneralLedgerFrame() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const hasCustomPermission = hasPermission(appUser, 'canViewFinance', appUser?.companyDefaultWriteRank);

  const searchParams = useSearchParams();
  const initialMainTab = searchParams.get('tab') === 'statements' ? 'statements' : 'ledger';
  const [activeMainTab, setActiveMainTab] = useState<'ledger' | 'statements'>(initialMainTab);

  const today = toKstDateString();
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [isRecentWeek, setIsRecentWeek] = useState(false);
  const [monthInput, setMonthInput] = useState('');
  const [selectedAccountCode, setSelectedAccountCode] = useState<string>('');

  const { isLoading, isLoadingMore, hasMore, loadMore, accounts, ledgerData } = useGeneralLedger(
    appUser?.company_code ?? undefined,
    startDate,
    endDate,
    isRecentWeek,
    selectedAccountCode
  );

  const handleMonthChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const monthVal = e.target.value;
    setMonthInput(monthVal);
    setIsRecentWeek(false);
    if (monthVal) {
      const [year, month] = monthVal.split('-');
      const firstDay = new Date(Number(year), Number(month) - 1, 1);
      const lastDay = new Date(Number(year), Number(month), 0);
      const toLocalISOString = (d: Date) => {
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        const day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
      };
      setStartDate(toLocalISOString(firstDay));
      setEndDate(toLocalISOString(lastDay));
    } else {
      setStartDate(today);
      setEndDate(today);
    }
  };

  const handleRecentWeekToggle = (e: React.ChangeEvent<HTMLInputElement>) => {
    const checked = e.target.checked;
    setIsRecentWeek(checked);
    if (checked) {
      setMonthInput('');
    } else {
      setStartDate(today);
      setEndDate(today);
    }
  };

  const handleSetToday = () => {
    setIsRecentWeek(false);
    setMonthInput('');
    setStartDate(today);
    setEndDate(today);
  };

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4 border border-gray-200 dark:border-neutral-800">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('이 메뉴를 열람할 권한이 부여되지 않았습니다.')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex border-b border-gray-200 dark:border-neutral-800 gap-8">
        <button
          type="button"
          onClick={() => setActiveMainTab('ledger')}
          className={`pb-3 text-base font-bold border-b-2 transition ${
            activeMainTab === 'ledger'
              ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-gray-400 hover:text-gray-600 dark:text-neutral-500 dark:hover:text-neutral-300'
          }`}
        >
          {t('계정별 원장')}
        </button>
        <button
          type="button"
          onClick={() => setActiveMainTab('statements')}
          className={`pb-3 text-base font-bold border-b-2 transition ${
            activeMainTab === 'statements'
              ? 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400'
              : 'border-transparent text-gray-400 hover:text-gray-600 dark:text-neutral-500 dark:hover:text-neutral-300'
          }`}
        >
          {t('재무제표')}
        </button>
      </div>

      {activeMainTab === 'statements' ? (
        <FinancialStatementsPanel />
      ) : (
        <>
          <GeneralLedgerFilterBar
            selectedAccountCode={selectedAccountCode}
            setSelectedAccountCode={setSelectedAccountCode}
            accounts={accounts}
            monthInput={monthInput}
            isRecentWeek={isRecentWeek}
            startDate={startDate}
            endDate={endDate}
            today={today}
            handleMonthChange={handleMonthChange}
            handleRecentWeekToggle={handleRecentWeekToggle}
            handleSetToday={handleSetToday}
            t={t}
          />

          <GeneralLedgerTable
            isLoading={isLoading}
            selectedAccountCode={selectedAccountCode}
            ledgerData={ledgerData}
            startDate={startDate}
            endDate={endDate}
            today={today}
            isRecentWeek={isRecentWeek}
            formatCurrency={formatCurrency}
            t={t}
          />

          {hasMore && (
            <div className="flex justify-center pt-2 pb-4">
              <button
                type="button"
                onClick={loadMore}
                disabled={isLoadingMore}
                className="px-6 py-2.5 bg-white dark:bg-neutral-800 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-semibold text-gray-700 dark:text-gray-200 hover:bg-gray-50 dark:hover:bg-neutral-700 transition disabled:opacity-50 shadow-sm"
              >
                {isLoadingMore ? t('불러오는 중...') : `${t('개 더보기')} (100)`}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

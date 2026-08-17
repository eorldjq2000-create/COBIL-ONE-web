"use client";

import React from 'react';
import { Calendar } from "lucide-react";
import { AccountItem } from './types';

interface GeneralLedgerFilterBarProps {
  selectedAccountCode: string;
  setSelectedAccountCode: (code: string) => void;
  accounts: AccountItem[];
  monthInput: string;
  isRecentWeek: boolean;
  startDate: string;
  endDate: string;
  today: string;
  handleMonthChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleRecentWeekToggle: (e: React.ChangeEvent<HTMLInputElement>) => void;
  handleSetToday: () => void;
  t: (key: string) => string;
}

export function GeneralLedgerFilterBar({
  selectedAccountCode,
  setSelectedAccountCode,
  accounts,
  monthInput,
  isRecentWeek,
  startDate,
  endDate,
  today,
  handleMonthChange,
  handleRecentWeekToggle,
  handleSetToday,
  t
}: GeneralLedgerFilterBarProps) {
  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl p-5 border border-gray-200 dark:border-neutral-800 shadow-sm flex flex-col xl:flex-row xl:items-center gap-6 justify-between">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        {/* 계정과목 선택 */}
        <div className="flex items-center gap-2">
          <label htmlFor="generalledgerfilterbar-select-1" className="text-sm font-semibold text-gray-700 dark:text-gray-300 min-w-max">{t('계정과목')}</label>
          <select id="generalledgerfilterbar-select-1"
            value={selectedAccountCode}
            onChange={(e) => setSelectedAccountCode(e.target.value)}
            className="w-full sm:w-64 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm focus:ring-2 focus:ring-indigo-500 bg-transparent font-medium text-gray-900 dark:text-white"
          >
            <option value="">{t('-- 계정과목을 선택하세요 --')}</option>
            {accounts.map(acc => (
              <option key={acc.id} value={acc.code}>[{acc.code}] {acc.name}</option>
            ))}
          </select>
        </div>

        {/* 필터 그룹 */}
        <div className="flex flex-wrap items-center gap-3 sm:border-l sm:border-gray-200 dark:sm:border-neutral-700 sm:pl-4">
          <div className="flex items-center gap-2 bg-gray-50 dark:bg-neutral-800 p-1.5 rounded-lg border border-gray-200 dark:border-neutral-700">
            <Calendar className="w-4 h-4 text-gray-500 ml-1" />
            <input 
              type="month"
              value={monthInput}
              onChange={handleMonthChange}
              className="px-2 py-1 text-sm bg-transparent outline-none w-32 text-gray-900 dark:text-white"
            />
          </div>
          
          <div className="flex items-center gap-2">
            <button 
              onClick={handleSetToday}
              className={`px-3 py-1.5 text-sm font-medium rounded-md transition-colors ${(!isRecentWeek && !monthInput && startDate === today && endDate === today) ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400' : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-neutral-800'}`}
            >
              {t('당일')}
            </button>
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700 dark:text-gray-300 cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-800 px-2 py-1.5 rounded-md">
              <input 
                type="checkbox"
                checked={isRecentWeek}
                onChange={handleRecentWeekToggle}
                className="w-4 h-4 text-indigo-600 rounded border-gray-300 focus:ring-indigo-500 cursor-pointer"
              />
              {t('최근 1주일')}
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

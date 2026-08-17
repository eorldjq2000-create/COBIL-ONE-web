"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface PayrollFilterBarProps {
  isDirectorOrAbove: boolean;
  uniqueBranches: string[];
  branchFilter: string;
  setBranchFilter: (branch: string) => void;
  onOpenAlbaModal: () => void;
  payrollFilterMonth: string;
  setPayrollFilterMonth: (month: string) => void;
  canViewAllPayroll: boolean;
  payday: string;
  setPayday: (payday: string) => void;
  onSavePayday: (payday: string) => void;
}

export function PayrollFilterBar({
  isDirectorOrAbove,
  uniqueBranches,
  branchFilter,
  setBranchFilter,
  onOpenAlbaModal,
  payrollFilterMonth,
  setPayrollFilterMonth,
  canViewAllPayroll,
  payday,
  setPayday,
  onSavePayday,
}: PayrollFilterBarProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center gap-3 shadow-sm">
      {isDirectorOrAbove && uniqueBranches.length > 1 && (
        <select
          value={branchFilter}
          onChange={(e) => setBranchFilter(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent"
        >
          <option value="">{t('전 지점 (섹션 분리)')}</option>
          {uniqueBranches.map((b) => (
            <option key={b} value={b}>{b}</option>
          ))}
        </select>
      )}
      
      <button
        onClick={onOpenAlbaModal}
        className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 rounded-lg text-xs font-bold transition flex items-center gap-1"
      >
        {t('🧮 알바/3.3% 원천징수 계산')}
      </button>

      <div className="flex items-center gap-2 ml-auto">
        <label htmlFor="payrollfilterbar-input-1" className="text-sm text-gray-500 font-medium">{t('귀속월:')}</label>
        <input id="payrollfilterbar-input-1"
          type="month"
          value={payrollFilterMonth}
          onChange={(e) => setPayrollFilterMonth(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent font-semibold"
        />
        {payrollFilterMonth && (
          <button onClick={() => setPayrollFilterMonth("")} className="text-xs text-indigo-500 hover:underline">
            {t('초기화')}
          </button>
        )}
      </div>
      {canViewAllPayroll && (
        <div className="flex items-center gap-2 text-sm text-gray-500 border-l dark:border-neutral-700 pl-3">
          <span>{t('급여일: 매월')}</span>
          <input
            type="number"
            min="1"
            max="31"
            value={payday}
            onChange={(e) => setPayday(e.target.value)}
            onBlur={(e) => onSavePayday(e.target.value)}
            placeholder={t('일')}
            className="w-14 px-2 py-1 border border-gray-300 dark:border-neutral-700 rounded bg-transparent text-center font-bold"
          />
          <span>{t('일')}</span>
        </div>
      )}
    </div>
  );
}

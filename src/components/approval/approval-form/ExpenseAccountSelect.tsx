"use client";

import React, { useSyncExternalStore } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { ACCOUNT_CHART } from '@/lib/finance/accountChart';

type Listener = () => void;
let bridgeDocType = '기안서';
let bridgeAccountCode = '';
let bridgeSpendDate = '';
let bridgeDepartmentId = '';
const bridgeListeners = new Set<Listener>();

export const approvalFormBridge = {
  getDocType: () => bridgeDocType,
  setDocType: (type: string) => {
    bridgeDocType = type;
    bridgeListeners.forEach((l) => l());
  },
  getAccountCode: () => bridgeAccountCode,
  setAccountCode: (code: string) => {
    bridgeAccountCode = code;
    bridgeListeners.forEach((l) => l());
  },
  getSpendDate: () => bridgeSpendDate,
  setSpendDate: (date: string) => {
    bridgeSpendDate = date;
    bridgeListeners.forEach((l) => l());
  },
  getDepartmentId: () => bridgeDepartmentId,
  setDepartmentId: (id: string) => {
    bridgeDepartmentId = id;
    bridgeListeners.forEach((l) => l());
  },
  subscribe: (listener: Listener) => {
    bridgeListeners.add(listener);
    return () => {
      bridgeListeners.delete(listener);
    };
  },
};

export function useApprovalFormBridge() {
  const docType = useSyncExternalStore(
    approvalFormBridge.subscribe,
    approvalFormBridge.getDocType,
    approvalFormBridge.getDocType
  );
  const accountCode = useSyncExternalStore(
    approvalFormBridge.subscribe,
    approvalFormBridge.getAccountCode,
    approvalFormBridge.getAccountCode
  );
  const spendDate = useSyncExternalStore(
    approvalFormBridge.subscribe,
    approvalFormBridge.getSpendDate,
    approvalFormBridge.getSpendDate
  );
  const departmentId = useSyncExternalStore(
    approvalFormBridge.subscribe,
    approvalFormBridge.getDepartmentId,
    approvalFormBridge.getDepartmentId
  );
  return {
    docType,
    setDocType: approvalFormBridge.setDocType,
    accountCode,
    setAccountCode: approvalFormBridge.setAccountCode,
    spendDate,
    setSpendDate: approvalFormBridge.setSpendDate,
    departmentId,
    setDepartmentId: approvalFormBridge.setDepartmentId,
  };
}

interface ExpenseAccountSelectProps {
  value?: string;
  onChange: (code: string) => void;
}

export function ExpenseAccountSelect({ value = '', onChange }: ExpenseAccountSelectProps) {
  const { t } = useLanguage();

  const expenseAccounts = ACCOUNT_CHART.filter(
    (acc) => acc.category === '비용' && acc.code.startsWith('8')
  );

  return (
    <div>
      <label htmlFor="expense-account-select" className="text-xs text-gray-400 font-bold block mb-1">
        {t('비용 계정과목 (선택사항)')}
      </label>
      <select
        id="expense-account-select"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
      >
        <option value="" className="text-gray-500">
          {t('계정과목 선택 안 함')}
        </option>
        {expenseAccounts.map((acc) => (
          <option key={acc.code} value={acc.code} className="text-gray-800 dark:text-neutral-200">
            {acc.code} - {t(acc.name)}
          </option>
        ))}
      </select>
    </div>
  );
}

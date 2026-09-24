'use client';

import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useTreasuryFlows } from "@/hooks/useTreasuryFlows";
import { shouldShowTreasuryAlert } from "./treasuryAlertRule";

export function TreasuryAlert() {
  const { t, formatCurrency } = useLanguage();
  const { currentBalance, loading } = useTreasuryFlows();

  if (!shouldShowTreasuryAlert({ currentBalance, loading })) return null;

  return (
    <div className="bg-red-50 dark:bg-red-900/30 border-l-4 border-red-500 p-4 mb-6 rounded-r-lg shadow-sm">
      <div className="flex items-start">
        <div className="flex-shrink-0">
          <AlertTriangle className="h-6 w-6 text-red-500 animate-pulse" />
        </div>
        <div className="ml-3">
          <h3 className="text-sm font-bold text-red-800 dark:text-red-300">
            {t('[긴급] 자금 경색(부도) 위험 경고')}
          </h3>
          <div className="mt-2 text-sm text-red-700 dark:text-red-400">
            <ul className="list-disc pl-5 mt-1 space-y-1">
              <li>{t('가용 잔액: ')}{formatCurrency(currentBalance)}</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

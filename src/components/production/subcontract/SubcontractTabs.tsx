"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { SubcontractOrderStatus } from '@/lib/production/subcontract/types';

interface Props {
  activeTab: 'ALL' | SubcontractOrderStatus;
  onChangeTab: (tab: 'ALL' | SubcontractOrderStatus) => void;
}

export function SubcontractTabs({ activeTab, onChangeTab }: Props) {
  const { t } = useLanguage();
  const tabs: Array<{ key: 'ALL' | SubcontractOrderStatus; label: string }> = [
    { key: 'ALL', label: t('전체') },
    { key: 'DRAFT', label: t('발주') },
    { key: 'ISSUED', label: t('출고됨') },
    { key: 'PARTIAL_RECEIVED', label: t('일부 입고') },
    { key: 'RECEIVED', label: t('입고 완료') },
    { key: 'SETTLED', label: t('정산 완료') },
  ];

  return (
    <div className="flex space-x-1">
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={() => onChangeTab(tab.key)}
          className={`border-b-2 px-3 py-2 text-xs font-medium transition ${
            activeTab === tab.key
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

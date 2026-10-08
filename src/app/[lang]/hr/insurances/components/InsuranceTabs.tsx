'use client';

import React from 'react';
import { Calculator, Users, FileText, BookOpen } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { InsuranceTabKey } from './insuranceView.logic';

interface InsuranceTabsProps {
  activeTab: InsuranceTabKey;
  onTabChange: (tab: InsuranceTabKey) => void;
  visibleTabs: InsuranceTabKey[];
}

export default function InsuranceTabs({
  activeTab,
  onTabChange,
  visibleTabs,
}: InsuranceTabsProps) {
  const { t } = useLanguage();

  const tabConfig: Array<{
    key: InsuranceTabKey;
    label: string;
    icon: React.ReactNode;
  }> = [
    {
      key: 'calculator',
      label: t('4대보험 계산기'),
      icon: <Calculator className="w-4 h-4" />,
    },
    {
      key: 'status',
      label: t('직원별 상태'),
      icon: <Users className="w-4 h-4" />,
    },
    {
      key: 'draft',
      label: t('신고 초안'),
      icon: <FileText className="w-4 h-4" />,
    },
    {
      key: 'ledger',
      label: t('월별 장부'),
      icon: <BookOpen className="w-4 h-4" />,
    },
  ];

  return (
    <div className="flex items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-3 overflow-x-auto">
      {tabConfig.map((item) => {
        if (!visibleTabs.includes(item.key)) {
          return null;
        }
        const isActive = activeTab === item.key;
        return (
          <button
            key={item.key}
            type="button"
            onClick={() => onTabChange(item.key)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              isActive
                ? 'bg-blue-600 text-white shadow-sm shadow-blue-500/20'
                : 'bg-white dark:bg-neutral-900 text-neutral-600 dark:text-neutral-400 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Plus, Building2, Truck, Receipt, CalendarClock } from 'lucide-react';

export type RentalTab = 'RENTAL' | 'LEASE' | 'BILLING' | 'AGING';

interface Props {
  activeTab: RentalTab;
  onTabChange: (tab: RentalTab) => void;
  onOpenCreate: () => void;
}

export function RentalHeader({ activeTab, onTabChange, onOpenCreate }: Props) {
  const { t } = useLanguage();

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <Building2 className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />
            <span>{t('리스·렌탈 계약 관리')}</span>
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            {t('자산 대여 및 임차 계약, 월 청구 전표 연동, 소멸시효 모니터링')}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenCreate}
          className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded-lg text-white bg-indigo-600 hover:bg-indigo-700 transition shadow-sm gap-2"
        >
          <Plus className="w-4 h-4" />
          <span>{t('계약 등록')}</span>
        </button>
      </div>

      <div className="flex border-b border-gray-200 dark:border-neutral-800 space-x-2">
        <button
          type="button"
          onClick={() => onTabChange('RENTAL')}
          className={`flex items-center gap-2 py-3 px-4 border-b-2 font-medium text-sm transition-colors ${
            activeTab === 'RENTAL'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>{t('대여(렌탈) 계약')}</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('LEASE')}
          className={`flex items-center gap-2 py-3 px-4 border-b-2 font-medium text-sm transition-colors ${
            activeTab === 'LEASE'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>{t('임차(리스) 계약')}</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('BILLING')}
          className={`flex items-center gap-2 py-3 px-4 border-b-2 font-medium text-sm transition-colors ${
            activeTab === 'BILLING'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400'
          }`}
        >
          <Receipt className="w-4 h-4" />
          <span>{t('월 청구 관리')}</span>
        </button>

        <button
          type="button"
          onClick={() => onTabChange('AGING')}
          className={`flex items-center gap-2 py-3 px-4 border-b-2 font-medium text-sm transition-colors ${
            activeTab === 'AGING'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 dark:border-indigo-400'
              : 'border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400'
          }`}
        >
          <CalendarClock className="w-4 h-4" />
          <span>{t('소멸시효 계산기')}</span>
        </button>
      </div>
    </div>
  );
}

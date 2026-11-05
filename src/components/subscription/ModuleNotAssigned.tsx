"use client";

import React from 'react';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { Lock, ArrowLeft } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export interface ModuleNotAssignedProps {
  moduleName?: string;
  moduleId?: string;
  onBack?: () => void;
}

export function ModuleNotAssigned({ moduleName, onBack }: ModuleNotAssignedProps) {
  const { t } = useLanguage();
  const router = useLocalizedRouter();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/dashboard');
    }
  };

  return (
    <div className="flex flex-col items-center justify-center p-8 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-lg mx-auto mt-12 text-center shadow-sm space-y-4 animate-in fade-in duration-300">
      <div className="w-16 h-16 bg-amber-100 dark:bg-amber-900/30 rounded-2xl flex items-center justify-center text-amber-600 dark:text-amber-400">
        <Lock className="w-8 h-8" />
      </div>
      <h2 className="text-xl font-bold text-neutral-800 dark:text-neutral-100">
        {moduleName ? `${moduleName} - ${t('이 모듈 좌석이 배정되지 않았습니다')}` : t('이 모듈 좌석이 배정되지 않았습니다')}
      </h2>
      <p className="text-neutral-500 dark:text-neutral-400 leading-relaxed text-sm">
        {t('대표(또는 관리자)에게 "직원 관리 > 모듈 이용 좌석"에서 배정을 요청하세요.')}
      </p>
      <div className="pt-2">
        <button
          type="button"
          onClick={handleBack}
          className="px-6 py-2.5 bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-700 dark:hover:bg-neutral-600 text-white font-medium rounded-xl transition-colors shadow-sm inline-flex items-center gap-2 text-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{t('뒤로 가기')}</span>
        </button>
      </div>
    </div>
  );
}

export default ModuleNotAssigned;

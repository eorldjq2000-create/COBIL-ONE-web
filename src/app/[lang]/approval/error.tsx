'use client';

import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export default function ApprovalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] p-6 text-center space-y-4">
      <div className="p-3 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 rounded-2xl">
        <AlertTriangle className="w-8 h-8" />
      </div>
      <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
        {t('전자결재 모듈을 불러오는 중 오류가 발생했습니다.')}
      </h2>
      <p className="text-xs text-neutral-500 max-w-md">
        {error?.message || t('일시적인 네트워크 지연일 수 있습니다. 다시 시도해 주세요.')}
      </p>
      <button
        onClick={() => reset()}
        className="flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        {t('다시 시도')}
      </button>
    </div>
  );
}

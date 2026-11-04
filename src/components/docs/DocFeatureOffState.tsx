'use client';

import React from 'react';
import { FolderLock } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export default function DocFeatureOffState() {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col items-center justify-center p-12 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-xs max-w-xl mx-auto my-12">
      <div className="p-4 bg-amber-50 dark:bg-amber-950/40 rounded-full text-amber-600 dark:text-amber-400 mb-4">
        <FolderLock className="w-10 h-10" />
      </div>
      <h2 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">
        {t('사내 문서함')}
      </h2>
      <p className="text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed">
        {t('문서함은 준비 중입니다. 지금은 결재 첨부로 보관해 주세요.')}
      </p>
    </div>
  );
}

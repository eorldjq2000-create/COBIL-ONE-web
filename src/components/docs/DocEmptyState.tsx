'use client';

import React from 'react';
import { FileText, Upload } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface DocEmptyStateProps {
  canWrite: boolean;
  onUpload?: () => void;
}

export default function DocEmptyState({ canWrite, onUpload }: DocEmptyStateProps) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col items-center justify-center p-12 text-center border border-dashed border-neutral-300 dark:border-neutral-700 rounded-xl bg-neutral-50/50 dark:bg-neutral-900/50 my-6">
      <div className="p-3 bg-neutral-100 dark:bg-neutral-800 rounded-full text-neutral-400 mb-3">
        <FileText className="w-8 h-8" />
      </div>
      <p className="text-sm font-medium text-neutral-600 dark:text-neutral-400 mb-4">
        {t('문서가 없습니다')}
      </p>
      {canWrite && onUpload && (
        <button
          type="button"
          onClick={onUpload}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs transition"
        >
          <Upload className="w-3.5 h-3.5" />
          {t('올리기')}
        </button>
      )}
    </div>
  );
}

"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  totalCount: number;
  itemsPerPage: number;
  onPageChange: (page: number) => void;
}

export default function Pagination({
  currentPage,
  totalPages,
  totalCount,
  itemsPerPage,
  onPageChange,
}: PaginationProps) {
    const { t } = useLanguage();
  if (totalPages <= 1) return null;

  return (
    <div className="border-t border-neutral-200 dark:border-neutral-800 p-4 flex flex-col sm:flex-row items-center justify-between bg-neutral-50 dark:bg-neutral-900 gap-4">
      <span className="text-sm text-neutral-500 dark:text-neutral-400 text-center sm:text-left">
        {t('총')}{totalCount}{t('개 중')}{(currentPage - 1) * itemsPerPage + 1}-{Math.min(currentPage * itemsPerPage, totalCount)}
      </span>
      <div className="flex items-center gap-2">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="px-3 py-1.5 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-850 text-neutral-700 dark:text-neutral-350 disabled:opacity-50 hover:bg-neutral-50 transition-colors"
        >
          {t('이전')}</button>
        <span className="text-xs font-bold text-neutral-900 dark:text-white px-2">
          {currentPage} / {totalPages}
        </span>
        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="px-3 py-1.5 text-xs font-bold border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-850 text-neutral-700 dark:text-neutral-350 disabled:opacity-50 hover:bg-neutral-50 transition-colors"
        >
          {t('다음')}</button>
      </div>
    </div>
  );
}

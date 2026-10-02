"use client";

import React from 'react';
import { Search, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface ApprovalSearchBoxProps {
  searchQuery: string;
  onSearchChange: (val: string) => void;
  placeholder?: string;
}

export default function ApprovalSearchBox({
  searchQuery,
  onSearchChange,
  placeholder,
}: ApprovalSearchBoxProps) {
  const { t } = useLanguage();

  return (
    <div className="relative w-full">
      <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
        <Search className="w-4 h-4" />
      </div>
      <input
        type="text"
        value={searchQuery}
        onChange={(e) => onSearchChange(e.target.value)}
        placeholder={placeholder || t('제목, 기안자, 문서 종류 검색...')}
        className={[
          'w-full pl-10 pr-9 py-2 text-xs bg-white dark:bg-neutral-900',
          'border border-gray-200 dark:border-neutral-800 rounded-xl',
          'focus:ring-2 focus:ring-indigo-500 focus:outline-none',
          'dark:text-white transition shadow-2xs',
        ].join(' ')}
      />
      {searchQuery && (
        <button
          type="button"
          onClick={() => onSearchChange('')}
          className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
          aria-label={t('검색어 초기화')}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export function GeneralLedgerHeader() {
  const { t } = useLanguage();

  return (
    <div className="flex items-center gap-4 mb-2">
      <Link href="/finance" className="p-2 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-full transition">
        <ArrowLeft className="w-6 h-6 text-gray-500" />
      </Link>
      <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
        {t('총계정원장 (General Ledger)')}
      </h1>
    </div>
  );
}

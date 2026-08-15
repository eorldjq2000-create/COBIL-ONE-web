'use client';

import React from 'react';
import Link from 'next/link';
import { Zap, Package, Users, Plus } from 'lucide-react';
import { 
  MobileQuickExpenseModal, 
  MobileStockInOutModal, 
  MobileClockInModal 
} from "@/components/mobile/MobileQuickActionModals";

interface MobileQuickActionsGridProps {
  lang: string;
  isExpenseModalOpen: boolean;
  isStockModalOpen: boolean;
  isClockInModalOpen: boolean;
  setIsExpenseModalOpen: (open: boolean) => void;
  setIsStockModalOpen: (open: boolean) => void;
  setIsClockInModalOpen: (open: boolean) => void;
  t: (key: string) => string;
}

export function MobileQuickActionsGrid({
  lang,
  isExpenseModalOpen,
  isStockModalOpen,
  isClockInModalOpen,
  setIsExpenseModalOpen,
  setIsStockModalOpen,
  setIsClockInModalOpen,
  t
}: MobileQuickActionsGridProps) {
  return (
    <div className="space-y-3">
      <h2 className="text-sm font-bold text-neutral-500 uppercase tracking-wider">{t('빠른 작업')}</h2>
      <div className="grid grid-cols-4 gap-2">
        <button 
          onClick={() => setIsExpenseModalOpen(true)} 
          className="flex flex-col items-center gap-2 p-3 min-h-[72px] justify-center bg-white dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 rounded-2xl active:scale-95 transition-transform text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <Zap className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('지출/기안')}</span>
        </button>

        <button 
          onClick={() => setIsStockModalOpen(true)} 
          className="flex flex-col items-center gap-2 p-3 min-h-[72px] justify-center bg-white dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 rounded-2xl active:scale-95 transition-transform text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <Package className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('입출고')}</span>
        </button>

        <button 
          onClick={() => setIsClockInModalOpen(true)} 
          className="flex flex-col items-center gap-2 p-3 min-h-[72px] justify-center bg-white dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 rounded-2xl active:scale-95 transition-transform text-left cursor-pointer"
        >
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('출퇴근')}</span>
        </button>

        <Link href={`/${lang}/mobile/settings`} prefetch={false} className="flex flex-col items-center gap-2 p-3 min-h-[72px] justify-center bg-white dark:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 rounded-2xl active:scale-95 transition-transform">
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-900/20 text-purple-600 dark:text-purple-400 flex items-center justify-center">
            <Plus className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-700 dark:text-neutral-300">{t('설정')}</span>
        </Link>
      </div>

      <MobileQuickExpenseModal
        isOpen={isExpenseModalOpen}
        onClose={() => setIsExpenseModalOpen(false)}
      />
      <MobileStockInOutModal
        isOpen={isStockModalOpen}
        onClose={() => setIsStockModalOpen(false)}
      />
      <MobileClockInModal
        isOpen={isClockInModalOpen}
        onClose={() => setIsClockInModalOpen(false)}
      />
    </div>
  );
}

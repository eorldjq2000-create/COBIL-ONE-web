"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { TrendingUp, Users, FileText, Factory, ShieldCheck, Package } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { canActOnCurrentStep } from '@/lib/approval/lineHelpers';

interface MobileErpGridProps {
  lang: string;
  t: (key: string) => string;
}

export function MobileErpGrid({ lang, t }: MobileErpGridProps) {
  const { appUser } = useAuth();
  const [pendingApprovalCount, setPendingApprovalCount] = useState<number>(0);

  useEffect(() => {
    if (!appUser?.company_code || !appUser?.uid) return;
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    fetch(`/api/approval/docs?month=${month}&pending=1&slim=1`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.docs)) {
          const myPending = data.docs.filter((d: unknown) =>
            canActOnCurrentStep(d, appUser.uid, appUser.rank ?? undefined, appUser.role ?? undefined)
          );
          setPendingApprovalCount(myPending.length);
        }
      })
      .catch(() => {});
  }, [appUser?.company_code, appUser?.uid, appUser?.rank, appUser?.role]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-bold text-neutral-500 uppercase tracking-wider">
          {t('nav.erpModules')}
        </h2>
        <span className="text-xs font-semibold text-neutral-400">
          {t('모바일 최적화')}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {/* 1. 재무 (Finance) */}
        <Link 
          href={`/${lang}/finance/journal-entries`} 
          prefetch={false} 
          className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-blue-300"
        >
          <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-1.5">
            <TrendingUp className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
            {t('mod.finance')}
          </span>
        </Link>

        {/* 2. 인사 (HR) */}
        <Link 
          href={`/${lang}/hr`} 
          prefetch={false} 
          className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-emerald-300"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-1.5">
            <Users className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
            {t('mod.hr')}
          </span>
        </Link>

        {/* 3. 영업 (Sales) */}
        <Link 
          href={`/${lang}/orders/sales-orders`} 
          prefetch={false} 
          className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-indigo-300"
        >
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mb-1.5">
            <FileText className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
            {t('mod.sales')}
          </span>
        </Link>

        {/* 4. 생산·MES (Production) */}
        <Link 
          href={`/${lang}/production`} 
          prefetch={false} 
          className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-purple-300"
        >
          <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 flex items-center justify-center mb-1.5">
            <Factory className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
            {t('mod.production')}
          </span>
        </Link>

        {/* 5. 전자결재 (Approval) - 모바일 결재 진입 및 대기 배지 */}
        <Link 
          href={`/${lang}/mobile/approval`} 
          prefetch={false} 
          className="relative flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-amber-300"
        >
          {pendingApprovalCount > 0 && (
            <span className="absolute top-2 right-2 flex items-center justify-center min-w-5 h-5 px-1 bg-rose-500 text-white text-[10px] font-bold rounded-full font-mono shadow-sm">
              {pendingApprovalCount > 99 ? '99+' : pendingApprovalCount}
            </span>
          )}
          <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center mb-1.5">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
            {t('mod.approval')}
          </span>
        </Link>

        {/* 6. 창고·재고 (Warehouse) */}
        <Link 
          href={`/${lang}/warehouse`} 
          prefetch={false} 
          className="flex flex-col items-center justify-center p-3.5 bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl min-h-[88px] active:scale-95 transition-all shadow-sm hover:border-rose-300"
        >
          <div className="w-10 h-10 rounded-xl bg-rose-50 dark:bg-rose-900/30 text-rose-600 dark:text-rose-400 flex items-center justify-center mb-1.5">
            <Package className="w-5 h-5" />
          </div>
          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 text-center line-clamp-1">
            {t('mod.warehouse')}
          </span>
        </Link>
      </div>
    </div>
  );
}

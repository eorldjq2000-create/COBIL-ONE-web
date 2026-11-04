'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShoppingCart, Truck, CreditCard } from 'lucide-react';
import type { PortalSummaryResponse } from '@/lib/portal/client/types';

interface Props {
  summary: PortalSummaryResponse | null;
  loading: boolean;
}

export function PortalSummaryCards({ summary, loading }: Props) {
  const { t } = useLanguage();
  const pathname = usePathname();

  const langMatch = pathname?.match(/^\/([a-z]{2})(?:\/|$)/);
  const prefix = langMatch ? `/${langMatch[1]}` : '/ko';

  const ordersCount = summary?.in_progress_orders ?? 0;
  const shipmentsCount = summary?.shipments_this_month ?? 0;
  const balanceAmount = summary?.receivable_balance ?? 0;

  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
      {/* 1. 미결 주문 */}
      <Link
        href={`${prefix}/portal/orders`}
        className="p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-all flex items-center justify-between group"
      >
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {t('미결 주문')}
          </p>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
              {loading ? '-' : Intl.NumberFormat('ko-KR').format(ordersCount)}
            </span>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('건')}</span>
          </div>
        </div>
        <div className="w-12 h-12 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 flex items-center justify-center group-hover:scale-105 transition-transform">
          <ShoppingCart className="w-6 h-6" />
        </div>
      </Link>

      {/* 2. 이번 달 출하 */}
      <Link
        href={`${prefix}/portal/shipments`}
        className="p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-all flex items-center justify-between group"
      >
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {t('이번 달 출하')}
          </p>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
              {loading ? '-' : Intl.NumberFormat('ko-KR').format(shipmentsCount)}
            </span>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('건')}</span>
          </div>
        </div>
        <div className="w-12 h-12 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center group-hover:scale-105 transition-transform">
          <Truck className="w-6 h-6" />
        </div>
      </Link>

      {/* 3. 미수 잔액 */}
      <Link
        href={`${prefix}/portal/ledger`}
        className="p-5 bg-white dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-md transition-all flex items-center justify-between group"
      >
        <div>
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
            {t('미수 잔액')}
          </p>
          <div className="mt-2 flex items-baseline gap-1">
            <span className="text-2xl font-bold text-neutral-900 dark:text-neutral-50">
              {loading ? '-' : Intl.NumberFormat('ko-KR').format(balanceAmount)}
            </span>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">{t('원')}</span>
          </div>
        </div>
        <div className="w-12 h-12 rounded-lg bg-amber-50 dark:bg-amber-950/50 text-amber-600 dark:text-amber-400 flex items-center justify-center group-hover:scale-105 transition-transform">
          <CreditCard className="w-6 h-6" />
        </div>
      </Link>
    </div>
  );
}

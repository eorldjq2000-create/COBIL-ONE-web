"use client";

import React from 'react';
import dynamic from 'next/dynamic';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, TrendingUp, BarChart3, Boxes, ArrowUpRight, ArrowDownRight } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { useInventoryValuation } from '@/hooks/useInventoryValuation';
import AnalyticsChartSkeleton from '@/components/finance/AnalyticsChartSkeleton';

// next/dynamic을 활용한 차트 지연 로딩 및 CLS 0% 보장 Skeleton UI 제공
const AnalyticsChartContent = dynamic(
  () => import('@/components/finance/AnalyticsChartContent'),
  {
    ssr: false,
    loading: () => <AnalyticsChartSkeleton />
  }
);

export default function FinanceAnalyticsPage() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const { data: valuation, isLoading: isValuationLoading } = useInventoryValuation({
    company_code: appUser?.company_code ?? undefined,
    branchName: appUser?.branch || "전체",
    isExecutive: true
  });

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between flex-wrap gap-4">
          <div className="flex items-center gap-3">
            <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('지능형 손익 & ABC 분석 대시보드')}</h1>
              <p className="text-xs text-neutral-400">{t('서버 사이드 Pareto 80/20 알고리즘 기반 자재 금액 분류 및 손익 분석')}</p>
            </div>
          </div>
        </header>

        {/* 실시간 재고 평가액 KPI 카드 */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-500">{t('전사 실시간 재고 평가액')}</span>
              <div className="p-2 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-xl">
                <Boxes className="w-4 h-4" />
              </div>
            </div>
            <div className="flex items-baseline justify-between">
              <h3 className="text-2xl font-black text-neutral-900 dark:text-white">
                {isValuationLoading ? '-' : formatCurrency(valuation?.totalAssetValue || 0)}
              </h3>
              {valuation?.inventoryGrowthRate !== null && valuation?.inventoryGrowthRate !== undefined && (
                <span className={`text-xs font-bold flex items-center gap-0.5 ${
                  valuation.inventoryGrowthRate >= 0 ? 'text-emerald-500' : 'text-rose-500'
                }`}>
                  {valuation.inventoryGrowthRate >= 0 ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowDownRight className="w-3.5 h-3.5" />}
                  {Math.abs(valuation.inventoryGrowthRate).toFixed(1)}%
                </span>
              )}
            </div>
            <p className="text-[11px] text-neutral-400">
              {t('전월 평가액')}: {formatCurrency(valuation?.lastMonthValuation || 0)}
            </p>
          </div>
        </div>

        {/* Dynamic Import 차트 영역 */}
        <AnalyticsChartContent />
      </div>
    </SubscriptionGuard>
  );
}

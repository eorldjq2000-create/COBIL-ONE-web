"use client";

import React from 'react';
import dynamic from 'next/dynamic';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, TrendingUp, BarChart3 } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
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
  const { t } = useLanguage();
  const { appUser } = useAuth();

  return (
    <SubscriptionGuard moduleId="finance">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center gap-3">
          <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('지능형 손익 & ABC 분석 대시보드')}</h1>
            <p className="text-xs text-neutral-400">{t('서버 사이드 Pareto 80/20 알고리즘 기반 자재 금액 분류 및 손익 분석')}</p>
          </div>
        </header>

        {/* Dynamic Import 차트 영역 */}
        <AnalyticsChartContent />
      </div>
    </SubscriptionGuard>
  );
}

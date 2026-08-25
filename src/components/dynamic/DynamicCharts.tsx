'use client';

import dynamic from 'next/dynamic';
import React from 'react';

const ChartSkeleton = ({ height = '260px' }: { height?: string }) => (
  <div
    style={{ height }}
    className="w-full flex items-center justify-center bg-slate-50/50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-800/60 animate-pulse"
  >
    <div className="flex flex-col items-center gap-2 text-slate-400 dark:text-slate-500">
      <div className="w-8 h-8 rounded-full border-2 border-slate-300 dark:border-slate-600 border-t-transparent animate-spin" />
      <span className="text-xs font-medium">차트 로딩 중...</span>
    </div>
  </div>
);

export const DynamicSalesRevenueChart = dynamic(
  () => import('@/components/sales/frames/sub/SalesRevenueChart'),
  {
    ssr: false,
    loading: () => <ChartSkeleton height="280px" />,
  }
);

export const DynamicDashboardPieChart = dynamic(
  () => import('@/components/DashboardPieChart'),
  {
    ssr: false,
    loading: () => <ChartSkeleton height="260px" />,
  }
);

export const DynamicAnalyticsAreaChart = dynamic(
  () => import('@/app/[lang]/(dashboard)/analytics/AnalyticsAreaChart'),
  {
    ssr: false,
    loading: () => <ChartSkeleton height="320px" />,
  }
);

export const DynamicExpenseCategoryPieChart = dynamic(
  () => import('@/components/finance/ExpenseCategoryPieChart'),
  {
    ssr: false,
    loading: () => <ChartSkeleton height="260px" />,
  }
);

export const DynamicMicroStopChart = dynamic(
  () => import('@/components/dashboard/MicroStopChart'),
  {
    ssr: false,
    loading: () => <ChartSkeleton height="220px" />,
  }
);

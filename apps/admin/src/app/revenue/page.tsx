"use client";

import { useState } from 'react';
import { Download, RefreshCw, Calculator } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useRevenue } from '@/hooks/useRevenue';
import { RevenueKpiGrid } from '@/components/revenue/RevenueKpiGrid';
import { MrrTrendChart } from '@/components/revenue/MrrTrendChart';
import { ModuleRevenueTable } from '@/components/revenue/ModuleRevenueTable';
import { RevenueRecalculateModal } from '@/components/revenue/RevenueRecalculateModal';

export default function RevenuePage() {
  const { appUser } = useAuth();
  const {
    kpi,
    history,
    moduleBreakdown,
    currentMonth,
    loading,
    isRecalculating,
    refetch,
    recalculate,
    exportCsv,
  } = useRevenue();

  const [isModalOpen, setIsModalOpen] = useState(false);
  const isSuperAdmin = (appUser as any)?.superAdmin === true || appUser?.role === 'admin';

  return (
    <div className="p-6 md:p-8 space-y-8 max-w-7xl mx-auto">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            매출 대시보드
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            월 반복 매출(MRR), ARR 및 12개월 성장 지표 분석
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => refetch()}
            disabled={loading}
            className="px-3.5 py-2 text-sm font-medium rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 transition-colors flex items-center gap-2 shadow-sm"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            새로고침
          </button>

          <button
            onClick={exportCsv}
            disabled={loading || history.length === 0}
            className="px-3.5 py-2 text-sm font-medium rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 transition-colors flex items-center gap-2 shadow-sm"
          >
            <Download className="w-4 h-4" />
            CSV 내보내기
          </button>

          {isSuperAdmin && (
            <button
              onClick={() => setIsModalOpen(true)}
              disabled={loading || isRecalculating}
              className="px-3.5 py-2 text-sm font-medium rounded-xl bg-blue-600 hover:bg-blue-700 text-white transition-colors flex items-center gap-2 shadow-sm"
            >
              <Calculator className="w-4 h-4" />
              지표 재계산
            </button>
          )}
        </div>
      </div>

      {/* KPI Grid */}
      <RevenueKpiGrid kpi={kpi} loading={loading} />

      {/* 12-Month MRR Trend Chart */}
      <MrrTrendChart history={history} loading={loading} />

      {/* Module Revenue Table */}
      <ModuleRevenueTable moduleBreakdown={moduleBreakdown} loading={loading} />

      {/* SuperAdmin Recalculate Modal */}
      <RevenueRecalculateModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onRecalculate={recalculate}
        currentMonth={currentMonth}
        isRecalculating={isRecalculating}
      />
    </div>
  );
}

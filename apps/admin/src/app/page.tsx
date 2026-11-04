'use client';

import { useDashboardData } from '@/hooks/useDashboardData';
import { DashboardStatsGrid } from '@/components/dashboard/DashboardStatsGrid';
import { TokenLiabilityCard } from '@/components/dashboard/TokenLiabilityCard';
import { RevenueChart } from '@/components/dashboard/RevenueChart';
import { MaintenanceToggleButton } from '@/components/dashboard/MaintenanceToggleButton';

export default function AdminDashboard() {
  const {
    isMaintenance,
    stats,
    isLoading,
    chartView,
    customStartDate,
    customEndDate,
    setChartView,
    setCustomStartDate,
    setCustomEndDate,
    toggleMaintenance,
    chartData,
  } = useDashboardData();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px] text-gray-500 dark:text-neutral-400 font-medium">
        대시보드 데이터를 불러오는 중...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Dashboard</h1>
        <MaintenanceToggleButton isMaintenance={isMaintenance} onToggle={toggleMaintenance} />
      </div>

      {/* Token Liability Card */}
      <TokenLiabilityCard />

      {/* Stats Grid */}
      <DashboardStatsGrid stats={stats} />

      {/* Charts */}
      <RevenueChart 
        chartData={chartData}
        chartView={chartView}
        customStartDate={customStartDate}
        customEndDate={customEndDate}
        setChartView={setChartView}
        setCustomStartDate={setCustomStartDate}
        setCustomEndDate={setCustomEndDate}
      />
    </div>
  );
}

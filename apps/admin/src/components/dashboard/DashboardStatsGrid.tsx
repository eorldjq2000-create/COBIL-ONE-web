import { Users, DollarSign, Activity } from 'lucide-react';
import { DashboardStats } from '@/hooks/useDashboardData';

interface DashboardStatsGridProps {
  stats: DashboardStats;
}

export function DashboardStatsGrid({ stats }: DashboardStatsGridProps) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
      {/* 오늘 가입자 */}
      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-500 dark:text-gray-400">오늘 가입자</p>
            <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">{stats.todayUsers}</p>
          </div>
          <div className="bg-blue-50 p-3 rounded-lg">
            <Users className="w-6 h-6 text-blue-600" />
          </div>
        </div>
      </div>

      {/* 오늘 결제 건수 */}
      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-500 dark:text-gray-400">오늘 결제 건수</p>
            <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">{stats.todayPurchases}</p>
          </div>
          <div className="bg-green-50 p-3 rounded-lg">
            <Activity className="w-6 h-6 text-green-600" />
          </div>
        </div>
      </div>

      {/* 오늘 총 매출 */}
      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-500 dark:text-gray-400">오늘 총 매출</p>
            <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">₩{stats.todayRevenue.toLocaleString()}</p>
          </div>
          <div className="bg-indigo-50 p-3 rounded-lg">
            <DollarSign className="w-6 h-6 text-indigo-600" />
          </div>
        </div>
      </div>

      {/* 총 회원 수 */}
      <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-sm border border-gray-100 dark:border-neutral-800 p-6">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-medium text-gray-500 dark:text-gray-400">총 회원 수</p>
            <p className="text-3xl font-bold text-gray-900 dark:text-white mt-1">{stats.totalUsers}</p>
          </div>
          <div className="bg-purple-50 p-3 rounded-lg">
            <Users className="w-6 h-6 text-purple-600" />
          </div>
        </div>
      </div>
    </div>
  );
}

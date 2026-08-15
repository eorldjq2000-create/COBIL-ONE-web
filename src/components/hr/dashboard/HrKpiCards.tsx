"use client";

import React from "react";
import { Users, UserCheck, DollarSign, Calendar } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HrKpiCardsProps {
  isPastMonth: boolean;
  isSnapshotLoading?: boolean;
  displayStaffCount: number;
  displayAttendanceRate: number;
  displayPayrollAmount: number;
  displayLeaveCount: number;
}

export function HrKpiCards({
  isPastMonth,
  isSnapshotLoading,
  displayStaffCount,
  displayAttendanceRate,
  displayPayrollAmount,
  displayLeaveCount,
}: HrKpiCardsProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between">
        <div>
          <p className="text-xs text-neutral-400 font-bold">{isPastMonth ? t('월말 전사 총원') : t('전사 총 임직원 수')}</p>
          <h3 className="text-2xl font-black text-neutral-900 dark:text-white mt-1">
            {isSnapshotLoading ? "..." : displayStaffCount}명
          </h3>
        </div>
        <div className="p-3 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 rounded-xl">
          <Users className="w-6 h-6" />
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between">
        <div>
          <p className="text-xs text-neutral-400 font-bold">{isPastMonth ? t('월간 평균 출근율') : t('금일 전사 출근율')}</p>
          <h3 className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
            {isSnapshotLoading ? "..." : displayAttendanceRate}%
          </h3>
        </div>
        <div className="p-3 bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 rounded-xl">
          <UserCheck className="w-6 h-6" />
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between">
        <div>
          <p className="text-xs text-neutral-400 font-bold">{isPastMonth ? t('월간 총 지급 급여액') : t('당월 총 지급 급여액')}</p>
          <h3 className="text-xl font-black text-indigo-600 dark:text-indigo-400 mt-1">
            {isSnapshotLoading ? "..." : formatCurrency(displayPayrollAmount)}
          </h3>
        </div>
        <div className="p-3 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-xl">
          <DollarSign className="w-6 h-6" />
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 rounded-2xl shadow-sm flex items-center justify-between">
        <div>
          <p className="text-xs text-neutral-400 font-bold">{isPastMonth ? t('월간 총 휴가 승인 건수') : t('금일 휴가 / 연차')}</p>
          <h3 className="text-2xl font-black text-purple-600 dark:text-purple-400 mt-1">
            {isSnapshotLoading ? "..." : displayLeaveCount}{t(isPastMonth ? '건' : '명')}
          </h3>
        </div>
        <div className="p-3 bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400 rounded-xl">
          <Calendar className="w-6 h-6" />
        </div>
      </div>
    </div>
  );
}

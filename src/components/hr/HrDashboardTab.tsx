"use client";

import React from "react";
import { Calendar } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { HrHeadcountLedger } from "./dashboard/HrHeadcountLedger";
import { HrKpiCards } from "./dashboard/HrKpiCards";
import { HrQuickActions } from "./dashboard/HrQuickActions";

interface HrDashboardTabProps {
  allStaff: any[];
  attendances: any[];
  leaves: any[];
  payrolls: any[];
  todayKST: string;
  onSwitchTab: (tab: string) => void;
  payrollFilterMonth?: string;
  setPayrollFilterMonth?: (m: string) => void;
  hrSnapshot?: any;
  isSnapshotLoading?: boolean;
  loading?: boolean;
}

export function HrDashboardTab({
  allStaff,
  attendances,
  leaves,
  payrolls,
  todayKST,
  onSwitchTab,
  payrollFilterMonth,
  setPayrollFilterMonth,
  hrSnapshot,
  isSnapshotLoading,
  loading = false
}: HrDashboardTabProps) {
  const { t } = useLanguage();

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-neutral-100 dark:bg-neutral-800/60 rounded-2xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-neutral-100 dark:bg-neutral-800/60 rounded-2xl animate-pulse" />
      </div>
    );
  }

  const totalStaffCount = allStaff.length;
  const masterCount = allStaff.filter(s => s.role === 'master' || s.rank === '대표').length;
  const directorCount = allStaff.filter(s => s.rank === '이사' || s.rank === '본부장').length;
  const regularCount = allStaff.filter(s => s.role === 'staff' && s.rank !== '대표' && s.rank !== '이사').length;

  const todayAtt = attendances.filter(a => a.date === todayKST);
  const checkedInCount = todayAtt.filter(a => a.check_in).length;
  const todayLeaveCount = leaves.filter(l => l.start_date <= todayKST && l.end_date >= todayKST && l.status === 'APPROVED').length;
  
  const attendanceRate = totalStaffCount > 0 
    ? Math.round((checkedInCount / totalStaffCount) * 100) 
    : 0;

  const totalPayrollAmount = payrolls.reduce(
    (sum, p) =>
      sum +
      Number(p.base_salary || 0) +
      Number(p.bonus || 0) +
      Number(p.meals || 0) +
      Number(p.car_allowance || 0) +
      Number(p.child_allowance || 0) +
      Number(p.tenure_allowance || 0) +
      Number(p.other_allowance || 0),
    0
  );

  const currentMonthStr = new Date().toISOString().slice(0, 7);
  const isPastMonth = !!(payrollFilterMonth && payrollFilterMonth !== currentMonthStr);

  const displayStaffCount = isPastMonth ? (hrSnapshot?.total_employee_count || 0) : totalStaffCount;
  const displayAttendanceRate = isPastMonth ? (hrSnapshot?.average_attendance_rate || 0) : attendanceRate;
  const displayPayrollAmount = isPastMonth ? (hrSnapshot?.total_payroll_amount || 0) : totalPayrollAmount;
  const displayLeaveCount = isPastMonth ? (hrSnapshot?.total_leaves_count || 0) : todayLeaveCount;

  return (
    <div className="space-y-6">
      {/* 📅 Month Picker */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-4 rounded-2xl shadow-sm flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Calendar className="w-5 h-5 text-indigo-500" />
          <span className="font-bold text-sm text-neutral-800 dark:text-neutral-200">{t('대시보드 기준 월')}</span>
        </div>
        <input
          type="month"
          value={payrollFilterMonth || currentMonthStr}
          onChange={(e) => setPayrollFilterMonth?.(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
        />
      </div>

      <HrHeadcountLedger
        displayStaffCount={displayStaffCount}
        displayAttendanceRate={displayAttendanceRate}
        displayLeaveCount={displayLeaveCount}
        checkedInCount={checkedInCount}
        isPastMonth={isPastMonth}
        masterCount={masterCount}
        directorCount={directorCount}
        regularCount={regularCount}
        attendanceRate={attendanceRate}
      />

      <HrKpiCards
        isPastMonth={isPastMonth}
        isSnapshotLoading={isSnapshotLoading}
        displayStaffCount={displayStaffCount}
        displayAttendanceRate={displayAttendanceRate}
        displayPayrollAmount={displayPayrollAmount}
        displayLeaveCount={displayLeaveCount}
      />

      <HrQuickActions onSwitchTab={onSwitchTab} />
    </div>
  );
}

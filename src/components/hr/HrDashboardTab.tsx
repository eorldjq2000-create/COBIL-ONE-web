"use client";

import React from "react";
import { 
  Users, UserCheck, Clock, Calendar, DollarSign, 
  ChevronRight, Award, ShieldAlert, FileText, CheckSquare, Activity
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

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
  const { t, formatCurrency } = useLanguage();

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

  // 총원 계장 집계 연산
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

  const totalPayrollAmount = payrolls.reduce((sum, p) => sum + (Number(p.base_salary || 0) + Number(p.bonus || 0)), 0);

  const currentMonthStr = new Date().toISOString().slice(0, 7);
  const isPastMonth = payrollFilterMonth && payrollFilterMonth !== currentMonthStr;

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

      {/* 📊 전사 총원계장 (Headcount & Org Summary Bar) */}
      <div className="bg-gradient-to-r from-neutral-900 via-neutral-850 to-neutral-900 border border-neutral-800 p-6 rounded-2xl shadow-md text-white space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-500/20 rounded-xl text-blue-400">
              <Users className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-black">{t('전사 인사 총원계장 (Headcount Ledger)')}</h2>
              <p className="text-xs text-neutral-400">{t('전사 임직원 권한, 재직 현황 및 직급별 총원 집계')}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs font-bold bg-neutral-800/80 px-4 py-2 rounded-xl border border-neutral-700">
            <span className="text-emerald-400">● {t('기준 인원')}: {displayStaffCount}명</span>
            <span className="text-neutral-500">|</span>
            <span className="text-blue-400">● {isPastMonth ? t('평균 출근율') : t('오늘 출근')}: {isPastMonth ? `${displayAttendanceRate}%` : `${checkedInCount}명`}</span>
            <span className="text-neutral-500">|</span>
            <span className="text-purple-400">● {isPastMonth ? t('월간 휴가') : t('오늘 휴가')}: {displayLeaveCount}{t(isPastMonth ? '건' : '명')}</span>
          </div>
        </div>

        {/* 직급별 총원 세부 현황 */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-neutral-800/80 text-xs">
          <div className="bg-neutral-800/40 p-3 rounded-xl border border-neutral-700/50">
            <span className="text-neutral-400 font-bold block mb-1">👑 {t('대표 (Master)')}</span>
            <span className="text-base font-black text-amber-400">{masterCount}명</span>
          </div>
          <div className="bg-neutral-800/40 p-3 rounded-xl border border-neutral-700/50">
            <span className="text-neutral-400 font-bold block mb-1">👔 {t('임원 / 이사진')}</span>
            <span className="text-base font-black text-purple-400">{directorCount}명</span>
          </div>
          <div className="bg-neutral-800/40 p-3 rounded-xl border border-neutral-700/50">
            <span className="text-neutral-400 font-bold block mb-1">💼 {t('정직원 / 팀원')}</span>
            <span className="text-base font-black text-blue-400">{regularCount}명</span>
          </div>
          <div className="bg-neutral-800/40 p-3 rounded-xl border border-neutral-700/50">
            <span className="text-neutral-400 font-bold block mb-1">⚡ {t('오늘 출근율')}</span>
            <span className="text-base font-black text-emerald-400">{attendanceRate}%</span>
          </div>
        </div>
      </div>

      {/* 📈 4대 핵심 KPI Bento Cards */}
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

      {/* 🚀 Quick Actions & 비주얼 요약 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm space-y-4">
        <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2">
          <Activity className="w-5 h-5 text-blue-500" />
          {t('인사 퀵 액션 (Quick Navigation)')}
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            onClick={() => onSwitchTab('attendance')}
            className="p-4 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-950 dark:hover:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 text-left transition space-y-2 group"
          >
            <Clock className="w-5 h-5 text-emerald-500 group-hover:scale-110 transition" />
            <div className="font-bold text-xs text-neutral-800 dark:text-white">{t('근태 기록 조회')}</div>
            <div className="text-[11px] text-neutral-400">{t('출퇴근 이력 및 누적 시간')}</div>
          </button>

          <button
            onClick={() => onSwitchTab('payroll')}
            className="p-4 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-950 dark:hover:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 text-left transition space-y-2 group"
          >
            <DollarSign className="w-5 h-5 text-indigo-500 group-hover:scale-110 transition" />
            <div className="font-bold text-xs text-neutral-800 dark:text-white">{t('급여 명세서 발급')}</div>
            <div className="text-[11px] text-neutral-400">{t('4대보험 및 급여 대장')}</div>
          </button>

          <button
            onClick={() => onSwitchTab('leave')}
            className="p-4 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-950 dark:hover:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 text-left transition space-y-2 group"
          >
            <Calendar className="w-5 h-5 text-purple-500 group-hover:scale-110 transition" />
            <div className="font-bold text-xs text-neutral-800 dark:text-white">{t('연차 결재 승인')}</div>
            <div className="text-[11px] text-neutral-400">{t('휴가 신청 내역 모니터링')}</div>
          </button>

          <button
            onClick={() => onSwitchTab('staff')}
            className="p-4 bg-neutral-50 hover:bg-neutral-100 dark:bg-neutral-950 dark:hover:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 text-left transition space-y-2 group"
          >
            <Users className="w-5 h-5 text-amber-500 group-hover:scale-110 transition" />
            <div className="font-bold text-xs text-neutral-800 dark:text-white">{t('임직원 권한 제어')}</div>
            <div className="text-[11px] text-neutral-400">{t('직급 및 지점 락 스위치')}</div>
          </button>
        </div>
      </div>
    </div>
  );
}

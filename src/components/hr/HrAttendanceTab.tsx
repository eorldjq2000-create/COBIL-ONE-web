"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { HrAttendanceBranchCard } from "./HrAttendanceBranchCard";

interface HrAttendanceTabProps {
  attendances: any[];
  allStaff: any[];
  loading: boolean;
  attendanceFilterDate: string;
  setAttendanceFilterDate: (date: string) => void;
  branchFilter: string;
  setBranchFilter: (branch: string) => void;
  uniqueBranches: string[];
  visibleBranches: string[];
  expandedBranches: Record<string, boolean>;
  toggleBranch: (branch: string) => void;
  isDirectorOrAbove: boolean;
}

export function HrAttendanceTab({
  attendances,
  allStaff,
  loading,
  attendanceFilterDate,
  setAttendanceFilterDate,
  branchFilter,
  setBranchFilter,
  uniqueBranches,
  visibleBranches,
  expandedBranches,
  toggleBranch,
  isDirectorOrAbove,
}: HrAttendanceTabProps) {
  const { t } = useLanguage();

  const dateAttendances = attendanceFilterDate
    ? attendances.filter((a) => a.date === attendanceFilterDate)
    : attendances;

  const changeDateByDays = (days: number) => {
    if (!attendanceFilterDate) return;
    const d = new Date(attendanceFilterDate);
    d.setDate(d.getDate() + days);
    setAttendanceFilterDate(d.toISOString().split("T")[0]);
  };

  const goToToday = () => {
    const now = new Date();
    const nowKST = new Date(now.getTime() + 9 * 60 * 60 * 1000);
    setAttendanceFilterDate(nowKST.toISOString().split("T")[0]);
  };

  const workTypes = ["근무자", "알바", "프리랜서", "퇴직자"];

  return (
    <div className="space-y-4">
      {/* 날짜 및 지점 필터 헤더 */}
      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center shadow-sm">
        <div className="flex-1">
          {isDirectorOrAbove && uniqueBranches.length > 1 && (
            <select
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent font-medium"
            >
              <option value="">{t('전 지점 통합 (부서별)')}</option>
              {uniqueBranches.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          )}
        </div>

        <div className="flex-1 flex justify-center">
          <div className="flex items-center bg-gray-50 dark:bg-neutral-800/50 rounded-lg p-1 border border-gray-200 dark:border-neutral-700 shadow-inner">
            <button
              type="button"
              onClick={() => changeDateByDays(-1)}
              className="p-1.5 rounded hover:bg-white dark:hover:bg-neutral-700 hover:shadow-sm text-gray-600 dark:text-gray-300 transition-all cursor-pointer"
              title={t('이전 날짜')}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <div className="px-3 flex items-center">
              <input
                type="date"
                value={attendanceFilterDate}
                onChange={(e) => setAttendanceFilterDate(e.target.value)}
                className="bg-transparent border-none p-0 text-center font-bold text-gray-800 dark:text-gray-100 focus:ring-0 text-[15px] w-[130px] cursor-pointer"
              />
            </div>
            <button
              type="button"
              onClick={() => changeDateByDays(1)}
              className="p-1.5 rounded hover:bg-white dark:hover:bg-neutral-700 hover:shadow-sm text-gray-600 dark:text-gray-300 transition-all cursor-pointer"
              title={t('다음 날짜')}
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 flex justify-end">
          <button
            type="button"
            onClick={goToToday}
            className="px-4 py-1.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 font-semibold text-sm rounded-md border border-indigo-100 dark:border-indigo-800/50 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-colors shadow-sm cursor-pointer"
          >
            {t('오늘 (Today)')}
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-gray-400">{t('로딩 중...')}</div>
      ) : (
        <div className="space-y-3">
          {visibleBranches.map((branch) => {
            const branchStaff = allStaff.filter((s) => s.branch === branch);
            const isExpanded = expandedBranches[branch] !== false;

            return (
              <HrAttendanceBranchCard
                key={branch}
                branch={branch}
                branchStaff={branchStaff}
                isExpanded={isExpanded}
                toggleBranch={toggleBranch}
                dateAttendances={dateAttendances}
                workTypes={workTypes}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

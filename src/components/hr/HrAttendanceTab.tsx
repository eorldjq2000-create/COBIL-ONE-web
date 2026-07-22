"use client";

import React from "react";
import { Building2, ChevronLeft, ChevronRight, ChevronUp, ChevronDown } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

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

  const START_HOUR = 8;
  const END_HOUR = 23;
  const TOTAL_MINUTES = (END_HOUR - START_HOUR) * 60;

  const timeToPercent = (timeStr: string) => {
    if (!timeStr) return 0;
    const [h, m] = timeStr.split(":").map(Number);
    const mins = h * 60 + m - START_HOUR * 60;
    const clamped = Math.max(0, Math.min(mins, TOTAL_MINUTES));
    return (clamped / TOTAL_MINUTES) * 100;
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
              <div key={branch} className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                <button
                  onClick={() => toggleBranch(branch)}
                  className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <Building2 className="w-4 h-4 text-indigo-500" />
                    <span className="font-bold text-gray-800 dark:text-gray-100">{branch}</span>
                    <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">
                      {branchStaff.length}{t('건')}
                    </span>
                  </div>
                  {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                </button>

                {isExpanded && (
                  <div className="p-4 space-y-6">
                    {branchStaff.length === 0 ? (
                      <div className="py-6 text-center text-gray-400">{t('이 지점에 등록된 직원이 없습니다.')}</div>
                    ) : (
                      workTypes.map((wt) => {
                        const typeStaff = branchStaff.filter((s) => s.work_type === wt);
                        if (typeStaff.length === 0) return null;

                        return (
                          <div key={wt} className="space-y-2">
                            <h4 className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2 mb-3">
                              <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                              {t(wt)} <span className="text-xs text-gray-400 font-normal">({typeStaff.length})</span>
                            </h4>

                            <div className="divide-y divide-gray-100 dark:divide-neutral-800">
                              {typeStaff.map((staff) => {
                                const record = dateAttendances.find(
                                  (a) => a.uid === staff.uid || a.employee_name === staff.user_name || a.employee_name === staff.name
                                );
                                const empName = staff.user_name || staff.name || "?";
                                return (
                                  <div key={staff.uid} className="py-2.5 flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                      <div className={`w-8 h-8 rounded-full flex items-center justify-center font-bold text-xs shadow-sm ${record?.check_in ? 'bg-indigo-500 text-white' : 'bg-gray-200 dark:bg-neutral-700 text-gray-500'}`}>
                                        {empName.charAt(0)}
                                      </div>
                                      <span className="font-medium text-gray-800 dark:text-gray-200 text-sm">{empName} <span className="text-xs text-gray-400 font-normal">{staff.rank}</span></span>
                                    </div>
                                    <div className="text-xs">
                                      {record?.check_in ? (
                                        <span className="px-2.5 py-1 bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 rounded-md font-medium">
                                          {record.check_in} ~ {record.check_out || t('진행중')}
                                        </span>
                                      ) : (
                                        <span className="text-gray-400">{t('미출근')}</span>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

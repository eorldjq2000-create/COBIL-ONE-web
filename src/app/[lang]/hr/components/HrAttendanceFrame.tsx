"use client";

import React from "react";
import AttendanceTab from "@/components/hr/AttendanceTab";
import { HrAttendanceTab } from "@/components/hr/HrAttendanceTab";
import { useLanguage } from "@/contexts/LanguageContext";
import { useHrDashboard } from "@/hooks/useHrDashboard";

interface HrAttendanceFrameProps {
  hr: ReturnType<typeof useHrDashboard>;
  visibleBranches: string[];
}

export function HrAttendanceFrame({ hr, visibleBranches }: HrAttendanceFrameProps) {
  const { t } = useLanguage();

  return (
    <section 
      id="hr-attendance" 
      className="w-full shrink-0"
    >
      <main className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <AttendanceTab
          attendances={hr.attendances}
          allStaff={hr.allStaff}
          loading={hr.loading}
          attendanceFilterDate={hr.attendanceFilterDate}
          setAttendanceFilterDate={hr.setAttendanceFilterDate}
          branchFilter={hr.branchFilter}
          setBranchFilter={hr.setBranchFilter}
          uniqueBranches={hr.uniqueBranches}
          visibleBranches={visibleBranches}
          expandedBranches={hr.expandedBranches}
          toggleBranch={hr.toggleBranch}
          isDirectorOrAbove={Boolean(hr.isDirectorOrAbove)}
        />

        {/* 52시간제 준수 통계 리포트 서브 섹션 */}
        <div className="pt-6 border-t border-gray-200 dark:border-neutral-800">
          <div className="mb-4">
            <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <span className="p-1 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded">📊</span>
              {t('52시간제 준수 통계 리포트')}
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">{t('전사 근로시간 및 스케줄링 시각화 리포트입니다.')}</p>
          </div>
          <HrAttendanceTab
            attendances={hr.attendances}
            allStaff={hr.allStaff}
            loading={hr.loading}
            attendanceFilterDate={hr.attendanceFilterDate}
            setAttendanceFilterDate={hr.setAttendanceFilterDate}
            branchFilter={hr.branchFilter}
            setBranchFilter={hr.setBranchFilter}
            uniqueBranches={hr.uniqueBranches}
            visibleBranches={visibleBranches}
            expandedBranches={hr.expandedBranches}
            toggleBranch={hr.toggleBranch}
            isDirectorOrAbove={Boolean(hr.isDirectorOrAbove)}
          />
        </div>
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  );
}

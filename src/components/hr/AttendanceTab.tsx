"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { AttendanceHeader } from './attendance/AttendanceHeader';
import { AttendanceBranchCard } from './attendance/AttendanceBranchCard';

interface AttendanceTabProps {
  attendances: any[];
  allStaff: any[];
  uniqueBranches: string[];
  expandedBranches: Record<string, boolean>;
  visibleBranches: string[];
  attendanceFilterDate: string;
  setAttendanceFilterDate: (date: string) => void;
  branchFilter: string;
  setBranchFilter: (branch: string) => void;
  isDirectorOrAbove: boolean;
  loading: boolean;
  toggleBranch: (branch: string) => void;
}

export default function AttendanceTab({
  attendances,
  allStaff,
  uniqueBranches,
  expandedBranches,
  visibleBranches,
  attendanceFilterDate,
  setAttendanceFilterDate,
  branchFilter,
  setBranchFilter,
  isDirectorOrAbove,
  loading,
  toggleBranch,
}: AttendanceTabProps) {
  const { t } = useLanguage();

  const dateAttendances = attendanceFilterDate
    ? attendances.filter((a) => {
        if (a.date === attendanceFilterDate) return true;

        // 새벽 퇴근(익일) 또는 미퇴근인 경우, 다음 날(오늘)에도 표시되도록 수정
        const filterDateObj = new Date(attendanceFilterDate);
        const aDateObj = new Date(a.date);
        const diffDays = (filterDateObj.getTime() - aDateObj.getTime()) / (1000 * 3600 * 24);

        if (diffDays === 1) {
          if (!a.check_out) return true;

          if (a.check_in && a.check_out) {
            const [inH, inM] = a.check_in.split(':').map(Number);
            const [outH, outM] = a.check_out.split(':').map(Number);
            // 체크아웃 시간이 체크인 시간보다 작으면 자정(24시)을 넘긴 것으로 간주
            if (outH * 60 + outM < inH * 60 + inM) return true;
          }
        }
        return false;
      })
    : attendances;

  return (
    <div className="space-y-4">
      <AttendanceHeader
        uniqueBranches={uniqueBranches}
        branchFilter={branchFilter}
        setBranchFilter={setBranchFilter}
        attendanceFilterDate={attendanceFilterDate}
        setAttendanceFilterDate={setAttendanceFilterDate}
        isDirectorOrAbove={isDirectorOrAbove}
      />

      {loading ? (
        <div className="py-12 text-center text-gray-400">{t('로딩 중...')}</div>
      ) : (
        <div className="space-y-3">
          {visibleBranches.map((branch) => (
            <AttendanceBranchCard
              key={branch}
              branch={branch}
              allStaff={allStaff}
              dateAttendances={dateAttendances}
              isExpanded={expandedBranches[branch] !== false}
              attendanceFilterDate={attendanceFilterDate}
              onToggle={toggleBranch}
            />
          ))}
        </div>
      )}
    </div>
  );
}

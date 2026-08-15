"use client";

import React from 'react';
import { Building2, ChevronUp, ChevronDown } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { AttendanceTimeline } from './AttendanceTimeline';

interface AttendanceBranchCardProps {
  branch: string;
  allStaff: any[];
  dateAttendances: any[];
  isExpanded: boolean;
  attendanceFilterDate: string;
  onToggle: (branch: string) => void;
}

const WORK_TYPES = ['근무자', '알바', '프리랜서', '퇴직자'];

export function AttendanceBranchCard({
  branch,
  allStaff,
  dateAttendances,
  isExpanded,
  attendanceFilterDate,
  onToggle,
}: AttendanceBranchCardProps) {
  const { t } = useLanguage();
  const branchStaff = allStaff.filter((s) => s.branch === branch);

  return (
    <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden">
      <button
        onClick={() => onToggle(branch)}
        className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors"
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
        <div className="p-4 space-y-8">
          {branchStaff.length === 0 ? (
            <div className="py-6 text-center text-gray-400">{t('이 지점에 등록된 직원이 없습니다.')}</div>
          ) : (
            WORK_TYPES.map((wt) => {
              const typeStaff = branchStaff.filter((s) => s.work_type === wt);
              if (typeStaff.length === 0) return null;

              return (
                <div key={wt} className="space-y-2">
                  <h4 className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2 mb-4">
                    <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                    {wt} <span className="text-xs text-gray-400 font-normal">({typeStaff.length})</span>
                  </h4>

                  <AttendanceTimeline
                    typeStaff={typeStaff}
                    dateAttendances={dateAttendances}
                    attendanceFilterDate={attendanceFilterDate}
                  />
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

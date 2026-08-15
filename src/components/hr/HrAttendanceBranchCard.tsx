"use client";

import React from "react";
import { Building2, ChevronUp, ChevronDown } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HrAttendanceBranchCardProps {
  branch: string;
  branchStaff: any[];
  isExpanded: boolean;
  toggleBranch: (branch: string) => void;
  dateAttendances: any[];
  workTypes: string[];
}

export function HrAttendanceBranchCard({
  branch,
  branchStaff,
  isExpanded,
  toggleBranch,
  dateAttendances,
  workTypes,
}: HrAttendanceBranchCardProps) {
  const { t } = useLanguage();

  return (
    <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden">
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
}

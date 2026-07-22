"use client";

import React from "react";
import { Users, Clock, Plus } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HrHeaderProps {
  tab: string;
  isCheckedIn: boolean;
  canViewAllPayroll: boolean;
  onCheckIn: () => void;
  onOpenPayrollSettings: () => void;
  onOpenPayrollForm: () => void;
  onOpenLeaveForm: () => void;
}

export function HrHeader({
  tab,
  isCheckedIn,
  canViewAllPayroll,
  onCheckIn,
  onOpenPayrollSettings,
  onOpenPayrollForm,
  onOpenLeaveForm,
}: HrHeaderProps) {
  const { t } = useLanguage();

  return (
    <div className="flex items-center justify-between">
      <h1 className="text-2xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
        <Users className="text-indigo-500" /> {t('인사 & 급여 관리')}
      </h1>
      <div className="flex gap-2">
        {tab === "attendance" && (
          <button
            onClick={onCheckIn}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition cursor-pointer ${
              isCheckedIn
                ? "bg-orange-500 hover:bg-orange-600 text-white shadow-sm"
                : "bg-green-500 hover:bg-green-600 text-white shadow-sm"
            }`}
          >
            <Clock className="w-4 h-4" />
            {isCheckedIn ? t('퇴근 처리') : t('출근 처리')}
          </button>
        )}
        {tab === "payroll" && canViewAllPayroll && (
          <>
            <button
              onClick={onOpenPayrollSettings}
              className="flex items-center gap-2 px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 dark:bg-neutral-800 dark:text-gray-300 rounded-lg text-sm font-medium transition cursor-pointer"
            >
              {t('⚙️ 급여 설정')}
            </button>
            <button
              onClick={onOpenPayrollForm}
              className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {t('급여 등록')}
            </button>
          </>
        )}
        {tab === "leave" && (
          <button
            onClick={onOpenLeaveForm}
            className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-medium transition shadow-sm cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {t('휴가 신청')}
          </button>
        )}
      </div>
    </div>
  );
}

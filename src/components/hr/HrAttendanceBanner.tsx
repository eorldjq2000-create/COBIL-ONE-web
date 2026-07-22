"use client";

import React from "react";
import { Clock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HrAttendanceBannerProps {
  todayAttendance: any;
  isCheckedIn: boolean;
}

export function HrAttendanceBanner({ todayAttendance, isCheckedIn }: HrAttendanceBannerProps) {
  const { t } = useLanguage();

  const isCheckedOut = Boolean(todayAttendance?.check_out);

  return (
    <div
      className={`rounded-xl p-4 flex items-center gap-3 border shadow-sm transition-all ${
        isCheckedOut
          ? "bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-300 border-green-200 dark:border-green-800/50"
          : isCheckedIn
          ? "bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-300 border-yellow-200 dark:border-yellow-800/50"
          : "bg-gray-50 dark:bg-neutral-800/60 text-gray-500 dark:text-gray-400 border-gray-200 dark:border-neutral-700"
      }`}
    >
      <Clock className="w-5 h-5 shrink-0" />
      <span className="text-sm font-medium">
        {isCheckedOut
          ? `오늘 ${todayAttendance.check_in} 출근 · ${todayAttendance.check_out} 퇴근 완료`
          : isCheckedIn
          ? `오늘 ${todayAttendance.check_in} 출근 · 퇴근 전`
          : t('오늘 아직 출근 기록이 없습니다.')}
      </span>
    </div>
  );
}

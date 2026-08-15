"use client";

import React from "react";
import { Users } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HrHeadcountLedgerProps {
  displayStaffCount: number;
  displayAttendanceRate: number;
  displayLeaveCount: number;
  checkedInCount: number;
  isPastMonth: boolean;
  masterCount: number;
  directorCount: number;
  regularCount: number;
  attendanceRate: number;
}

export function HrHeadcountLedger({
  displayStaffCount,
  displayAttendanceRate,
  displayLeaveCount,
  checkedInCount,
  isPastMonth,
  masterCount,
  directorCount,
  regularCount,
  attendanceRate,
}: HrHeadcountLedgerProps) {
  const { t } = useLanguage();

  return (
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
  );
}

"use client";

import React from "react";
import { Clock, Calendar, DollarSign, Users, Activity } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HrQuickActionsProps {
  onSwitchTab: (tab: string) => void;
}

export function HrQuickActions({ onSwitchTab }: HrQuickActionsProps) {
  const { t } = useLanguage();

  return (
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
  );
}

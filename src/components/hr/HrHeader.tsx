"use client";

import React from "react";
import { Users, Clock, Plus, Sparkles, BookOpen } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useGuideTour } from "@/contexts/GuideTourContext";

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
  const { startTour, openManual } = useGuideTour();

  const handleStartHrTour = () => {
    startTour([
      {
        title: t("👥 인사 & 노무 관리 1분 가이드"),
        description: t("임직원 근태 관리, 주 52시간 컴플라이언스 모니터링, 4대보험 및 급여 자동 정산 시스템입니다."),
        moduleKey: "hr",
      },
      {
        title: t("⏰ 근로기준법 주 52시간 한도 가드"),
        description: t("연장근로 한도를 실시간 감지하여 48시간 도달 시 사전 경고를 발송하고 초과 근로를 방지합니다."),
        moduleKey: "hr",
      },
      {
        title: t("💵 법정 퇴직금 & 연차수당 자동 정산"),
        description: t("근로기준법 제34조에 따른 퇴직금 공식과 잔여 연차수당을 원터치로 산출하여 노무 리스크를 제로화합니다."),
        moduleKey: "hr",
      },
    ]);
  };

  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 shadow-sm">
      <h1 className="text-xl font-bold flex items-center gap-2 text-gray-900 dark:text-white">
        <Users className="text-indigo-500 w-6 h-6" /> {t('인사 & 급여 관리')}
      </h1>
      <div className="flex items-center flex-wrap gap-2">
        <button
          type="button"
          onClick={handleStartHrTour}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl transition shadow-xs"
        >
          <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
          {t("✨ 인사 1분 투어 ?")}
        </button>

        <button
          type="button"
          onClick={() => openManual("hr")}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded-xl transition"
        >
          <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
          {t("📖 노무 매뉴얼")}
        </button>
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

"use client";

import React from "react";
import { Users, Clock, Building2, Lock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface HrKpiCardsProps {
  allStaff: any[];
  attendances: any[];
  leaves: any[];
  payday: string;
  todayKST: string;
}

export function HrKpiCards({
  allStaff,
  attendances,
  leaves,
  payday,
  todayKST,
}: HrKpiCardsProps) {
  const { t } = useLanguage();

  const todayAtt = attendances.filter((a) => a.date === todayKST && a.check_in);
  const attRate = allStaff.length > 0 ? Math.round((todayAtt.length / allStaff.length) * 100) : 0;
  
  const currentMonthStr = new Date().toISOString().slice(0, 7);
  const approvedLeaves = leaves.filter((l) => l.start_date?.startsWith(currentMonthStr) && l.status === "APPROVED");
  const pendingLeaves = leaves.filter((l) => l.status === "PENDING");
  
  const todayDateNum = new Date().getDate();
  const paydayNum = Number(payday || 0);
  const isPaydayToday = paydayNum > 0 && todayDateNum === paydayNum;
  const paydayDday = paydayNum > 0 ? (paydayNum - todayDateNum + 31) % 31 : null;

  const noCheckOutAtt = attendances.filter((a) => a.check_in && !a.check_out && a.date !== todayKST);

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {/* 1. 출근율 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded-xl shrink-0">
          <Users className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-gray-500 font-medium">{t('오늘 출근율')}</p>
          <p className="text-lg font-bold text-gray-900 dark:text-white">
            {attRate}%
            <span className="text-xs text-gray-400 font-normal ml-1">
              ({todayAtt.length}/{allStaff.length}{t('명')})
            </span>
          </p>
        </div>
      </div>

      {/* 2. 휴가 승인 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-green-50 dark:bg-green-900/30 text-green-600 rounded-xl shrink-0">
          <Clock className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-gray-500 font-medium">{t('이번 달 휴가 승인')}</p>
          <p className="text-lg font-bold text-gray-900 dark:text-white">
            {approvedLeaves.length}{t('건')}
            <span className="text-xs text-amber-500 font-normal ml-1">
              ({t('대기')} {pendingLeaves.length}{t('건')})
            </span>
          </p>
        </div>
      </div>

      {/* 3. 급여일 D-Day */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-blue-50 dark:bg-blue-900/30 text-blue-600 rounded-xl shrink-0">
          <Building2 className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-gray-500 font-medium">{t('급여일 디데이')}</p>
          <p className="text-lg font-bold text-gray-900 dark:text-white">
            {payday ? `${t('매월')} ${payday}${t('일')}` : t('미설정')}
            <span className="text-xs text-indigo-500 font-normal ml-1">
              ({isPaydayToday ? "TODAY!" : paydayDday !== null ? `D-${paydayDday}` : "-"})
            </span>
          </p>
        </div>
      </div>

      {/* 4. 근태 예외 (미퇴근) */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 shadow-sm flex items-center gap-3">
        <div className="p-3 bg-amber-50 dark:bg-amber-900/30 text-amber-600 rounded-xl shrink-0">
          <Lock className="w-5 h-5" />
        </div>
        <div>
          <p className="text-xs text-gray-500 font-medium">{t('근태 예외 (미퇴근)')}</p>
          <p className="text-lg font-bold text-gray-900 dark:text-white">
            {noCheckOutAtt.length}{t('건')}
          </p>
        </div>
      </div>
    </div>
  );
}

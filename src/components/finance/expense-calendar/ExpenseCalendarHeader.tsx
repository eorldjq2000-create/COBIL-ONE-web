"use client";

import React from 'react';
import { Landmark, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { isHqBranch } from "@/lib/branch/isHqBranch";

interface ExpenseCalendarHeaderProps {
  isHQAuth: boolean;
  activeBranch: string;
  onBranchChange: (branch: string) => void;
  branches: string[];
  filterMonth: string;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onOpenAddModal: () => void;
}

export default function ExpenseCalendarHeader({
  isHQAuth,
  activeBranch,
  onBranchChange,
  branches,
  filterMonth,
  onPrevMonth,
  onNextMonth,
  onOpenAddModal,
}: ExpenseCalendarHeaderProps) {
  const { t } = useLanguage();

  const [y, m] = filterMonth.split('-');
  const displayMonth = `${y}년 ${Number(m)}월`;

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-4 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-4">
      {/* 지점 필터 및 일자 이동 */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5 text-xs font-bold text-gray-500">
          <Landmark className="w-4 h-4 text-indigo-500" />
          {t('지점 필터:')}
        </div>
        <select
          disabled={!isHQAuth}
          value={activeBranch}
          onChange={e => onBranchChange(e.target.value)}
          className="px-3 py-1.5 border border-gray-350 dark:border-neutral-700 rounded-xl text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none disabled:opacity-80 disabled:cursor-not-allowed"
        >
          {isHQAuth && <option value={t('전체')}>{t('🏢 전체 지점')}</option>}
          <option value={t('본사')}>{t('🏢 본사')}</option>
          {branches.filter(b => !isHqBranch(b)).map(b => (
            <option key={b} value={b}>🏢 {b}</option>
          ))}
        </select>
      </div>

      {/* 월 이동 컨트롤 */}
      <div className="flex items-center gap-3">
        <button onClick={onPrevMonth} className="p-1.5 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg text-gray-500 transition">
          <ChevronLeft className="w-5 h-5" />
        </button>
        <span className="text-sm font-extrabold text-gray-800 dark:text-white min-w-[90px] text-center">
          {displayMonth}
        </span>
        <button onClick={onNextMonth} className="p-1.5 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg text-gray-500 transition">
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* 지출 수동 등록 버튼 */}
      <button
        onClick={onOpenAddModal}
        className="px-4 py-2 bg-indigo-650 hover:bg-indigo-750 text-white rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-sm"
      >
        <Plus className="w-4 h-4" /> {t('지출 내역 직접 등록')}
      </button>
    </div>
  );
}

'use client';

import React from 'react';
import { ArrowLeft, Clock, Calendar as CalendarIcon, Save } from 'lucide-react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';

interface ShiftHeaderProps {
  selectedWeek: string;
  setSelectedWeek: (week: string) => void;
  onSaveSchedule: () => void;
  isSaving: boolean;
}

export function ShiftHeader({
  selectedWeek,
  setSelectedWeek,
  onSaveSchedule,
  isSaving
}: ShiftHeaderProps) {
  const { t } = useLanguage();

  return (
    <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm">
      <div className="flex items-center gap-4">
        <Link href="/production" className="p-2.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 rounded-xl transition">
          <ArrowLeft className="w-5 h-5 text-gray-700 dark:text-gray-200" />
        </Link>
        <div>
          <h1 className="text-xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <Clock className="w-6 h-6 text-indigo-600" />
            {t('교대근무 관리 (Shift Schedule & Attendance Sync)')}
          </h1>
          <p className="text-xs text-gray-500 dark:text-neutral-400 mt-0.5">
            {t('주간/야간 로스터 편성 및 실제 근태(Attendance check_in/out) 자동 생성으로 야간/휴일수당 급여 100% 자동 연동')}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1.5 bg-gray-100 dark:bg-neutral-800 px-3 py-2 rounded-xl text-xs font-bold">
          <CalendarIcon className="w-4 h-4 text-indigo-600" />
          <span>{t('주 시작일:')}</span>
          <input
            type="date"
            value={selectedWeek}
            onChange={(e) => setSelectedWeek(e.target.value)}
            className="bg-transparent border-none text-xs font-extrabold text-indigo-600 dark:text-indigo-400 focus:outline-hidden"
          />
        </div>

        <button
          onClick={onSaveSchedule}
          disabled={isSaving}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md shadow-indigo-500/20 flex items-center gap-1.5 transition disabled:opacity-50"
        >
          <Save className="w-4 h-4" />
          {isSaving ? t("저장 중...") : t('스케줄 저장 & 급여 연동')}
        </button>
      </div>
    </header>
  );
}

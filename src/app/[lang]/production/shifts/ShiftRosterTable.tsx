'use client';

import React from 'react';
import { UserCheck } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShiftType, SHIFT_TYPES } from './types';

interface ShiftRosterTableProps {
  loading: boolean;
  staffList: any[];
  weekDates: string[];
  scheduleGrid: Record<string, Record<string, ShiftType>>;
  onCellClick: (staffUid: string, dateStr: string) => void;
}

export function ShiftRosterTable({
  loading,
  staffList,
  weekDates,
  scheduleGrid,
  onCellClick
}: ShiftRosterTableProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm overflow-hidden">
      <h2 className="font-extrabold text-base text-gray-900 dark:text-white mb-4 flex items-center gap-2">
        <UserCheck className="w-5 h-5 text-indigo-600" />
        {t('주간 교대근무 편성표')} ({weekDates[0]} ~ {weekDates[6]})
      </h2>

      {loading ? (
        <div className="p-8 text-center text-gray-400 text-xs font-bold">{t('직원 및 스케줄 로딩 중...')}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-center text-xs">
            <thead className="bg-gray-50 dark:bg-neutral-800 text-gray-500 dark:text-neutral-400 font-bold">
              <tr>
                <th className="p-3 text-left rounded-l-xl">{t('직원명 / 직급')}</th>
                {weekDates.map((d) => {
                  const dayName = ['일', '월', '화', '수', '목', '금', '토'][new Date(d).getDay()];
                  const isSun = dayName === '일';
                  const isSat = dayName === '토';
                  return (
                    <th key={d} className={`p-3 min-w-[100px] ${isSun ? 'text-rose-500' : isSat ? 'text-blue-500' : ''}`}>
                      {d.slice(5)} ({dayName})
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-neutral-800 font-medium">
              {staffList.map(staff => (
                <tr key={staff.uid} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30 transition">
                  <td className="p-3 text-left font-bold text-gray-900 dark:text-white">
                    {staff.user_name || staff.name || '직원'}
                    <span className="text-[10px] text-gray-400 block font-normal">{staff.rank || '사원'} · {staff.branch || '본사'}</span>
                  </td>
                  {weekDates.map(d => {
                    const shiftType = scheduleGrid[staff.uid]?.[d] || 'DAY';
                    const shiftDef = SHIFT_TYPES[shiftType];
                    return (
                      <td key={d} className="p-2">
                        <button
                          onClick={() => onCellClick(staff.uid, d)}
                          className={`w-full py-2.5 px-2 rounded-xl text-xs font-extrabold transition-all shadow-xs hover:scale-105 active:scale-95 ${shiftDef.badgeColor}`}
                        >
                          {shiftType === 'DAY' ? '주간' : shiftType === 'NIGHT' ? '야간' : '휴무'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
              {staffList.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-gray-400 font-bold">
                    {t('등록된 직원이 없습니다.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

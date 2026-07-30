"use client";

import React from 'react';
import { ExpenseItem } from '@/hooks/useExpenseDashboard';
import { useLanguage } from "@/contexts/LanguageContext";

interface ExpenseCalendarGridProps {
  expenses: ExpenseItem[];
  filterMonth: string; // YYYY-MM
  onDeleteExpense?: (id: string) => void;
}

export default function ExpenseCalendarGrid({
  expenses,
  filterMonth,
  onDeleteExpense
}: ExpenseCalendarGridProps) {
    const { t, formatCurrency } = useLanguage();
  // 년, 월 파싱
  const [yearStr, monthStr] = filterMonth.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);

  // 1일의 요일 (0: 일, 1: 월, ... 6: 토)
  const firstDayIndex = new Date(year, month - 1, 1).getDay();
  // 해당 월의 총 일수
  const totalDays = new Date(year, month, 0).getDate();

  // 달력 격자 배열 생성
  const daysArray: (number | null)[] = [];
  // 1일 시작 전 공백 채우기
  for (let i = 0; i < firstDayIndex; i++) {
    daysArray.push(null);
  }
  // 실제 날짜 채우기
  for (let d = 1; d <= totalDays; d++) {
    daysArray.push(d);
  }
  // 7의 배수로 공백 채우기
  while (daysArray.length % 7 !== 0) {
    daysArray.push(null);
  }

  const weekdays = ['일', '월', '화', '수', '목', '금', '토'];

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm space-y-4">
      {/* 요일 헤더 */}
      <div className="grid grid-cols-7 text-center border-b dark:border-neutral-800 pb-3 text-xs font-black text-gray-400 dark:text-neutral-500">
        {weekdays.map((w, idx) => (
          <div key={idx} className={idx === 0 ? "text-red-500" : idx === 6 ? "text-blue-500" : ""}>
            {w}
          </div>
        ))}
      </div>

      {/* 달력 격자 바디 */}
      <div className="grid grid-cols-7 border-t border-l border-gray-100 dark:border-neutral-800/80">
        {daysArray.map((day, idx) => {
          if (day === null) {
            return (
              <div 
                key={`empty-${idx}`} 
                className="min-h-[110px] bg-gray-50/40 dark:bg-neutral-950/20 border-r border-b border-gray-100 dark:border-neutral-800/80"
              />
            );
          }

          // 해당 날짜 문자열 YYYY-MM-DD 생성 (자릿수 보정)
          const formattedDay = day < 10 ? `0${day}` : `${day}`;
          const dateKey = `${filterMonth}-${formattedDay}`;

          // 해당 날짜의 지출 항목 필터
          const dayExpenses = expenses.filter(e => e.date === dateKey);
          
          // 해당 날짜의 지출 총액
          const dayTotalAmount = dayExpenses.reduce((acc, curr) => acc + curr.amount, 0);

          return (
            <div 
              key={`day-${day}`} 
              className="min-h-[115px] p-2 border-r border-b border-gray-100 dark:border-neutral-850 bg-transparent flex flex-col justify-between"
            >
              {/* 상단: 날짜 및 일일 총액 표시 */}
              <div className="flex justify-between items-start font-bold">
                <span className={`text-xs ${idx % 7 === 0 ? "text-red-500" : idx % 7 === 6 ? "text-blue-500" : "text-gray-800 dark:text-gray-200"}`}>
                  {day}
                </span>
                {formatCurrency(dayTotalAmount > 0 && (
                  <span className="text-[10px] text-gray-500 dark:text-gray-400 font-mono">
                    {dayTotalAmount)}</span>
                )}
              </div>

              {/* 하단: 지출 라벨 출력 */}
              <div className="flex-1 mt-1.5 space-y-1 overflow-y-auto max-h-[80px] custom-scrollbar">
                {dayExpenses.map((exp) => {
                  const isFixed = exp.category === "FIXED";
                  return (
                    <div
                      key={exp.id}
                      onClick={() => onDeleteExpense && onDeleteExpense(exp.id)}
                      className={`text-[9px] p-1 rounded-md transition-all cursor-pointer font-bold select-none truncate ${
                        isFixed
                          ? "bg-red-50 hover:bg-red-100/80 dark:bg-red-950/20 text-red-650 dark:text-red-400 border border-red-100/50 dark:border-red-900/30"
                          : "bg-indigo-50/70 hover:bg-indigo-100/80 dark:bg-indigo-950/20 text-indigo-650 dark:text-indigo-400 border border-indigo-100/50 dark:border-indigo-900/30"
                      }`}
                      title={`${exp.title}: ${formatCurrency(exp.amount)} (${exp.branch}) - 클릭하여 삭제`}
                    >
                      <div className="flex justify-between items-center">
                        <span className="truncate">{exp.title}</span>
                        <span className="font-mono ml-0.5">{exp.amount >= 10000 ? `${Math.round(exp.amount / 10000)}만` : `${formatCurrency(exp.amount)}`}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

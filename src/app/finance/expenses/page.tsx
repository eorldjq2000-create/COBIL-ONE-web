"use client";

import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ExpenseCalendarTab from "@/components/finance/ExpenseCalendarTab";
import { Landmark } from "lucide-react";

function ExpensesContent() {
  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
      {/* 상단 헤더 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm animate-in fade-in">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-indigo-650">
            <Landmark className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">지점별 지출 현황 (캘린더)</h1>
            <p className="text-xs text-gray-400 mt-0.5">고정 지출 및 변동 지출을 지점별로 필터링하여 캘린더 형태로 조회</p>
          </div>
        </div>
      </div>

      {/* 지출 캘린더 메인 컴포넌트 */}
      <ExpenseCalendarTab />
    </div>
  );
}

export default function ExpensesPage() {
  return (
    <SubscriptionGuard moduleId="finance">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">지출 현황 데이터 로딩 중...</div>}>
        <ExpensesContent />
      </Suspense>
    </SubscriptionGuard>
  );
}

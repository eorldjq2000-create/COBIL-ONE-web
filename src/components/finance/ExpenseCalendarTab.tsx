"use client";

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useApiClient } from '@/lib/apiClient';
import { useExpenseDashboard } from '@/hooks/useExpenseDashboard';
import ExpenseSummaryCards from './ExpenseSummaryCards';
import ExpenseCalendarGrid from './ExpenseCalendarGrid';
import ExpenseCalendarHeader from './expense-calendar/ExpenseCalendarHeader';
import ExpenseAddModal from './expense-calendar/ExpenseAddModal';
import { isHqBranch } from '@/lib/branch/isHqBranch';

export default function ExpenseCalendarTab() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const {
    filterMonth,
    setFilterMonth,
    activeBranch,
    setActiveBranch,
    expenses,
    summary,
    handleAddExpense,
    handleDeleteExpense
  } = useExpenseDashboard();

  const [branches, setBranches] = useState<string[]>(['본사']);
  const [showAddModal, setShowAddModal] = useState(false);

  const isHQAuth = appUser?.role === 'master' || appUser?.role === 'admin' || isHqBranch(appUser?.branch) || appUser?.custom_permissions?.canViewAllBranches;

  // 지점 목록 동적 로드 (권한 에러 방지를 위해 공인 API 사용)
  useEffect(() => {
    const loadBranches = async () => {
      if (!appUser?.company_code) return;
      try {
        const res = await apiFetch("/api/companies/branches");
        if (res.ok) {
          const data = await res.json();
          const branchList = data.branches || [];
          setBranches(['본사', ...branchList]);
        }
      } catch (e) {
        console.error("지출 캘린더 지점 로드 실패:", e);
      }
    };
    loadBranches();
  }, [appUser?.company_code, apiFetch]);

  // 이전 달/다음 달 이동
  const handlePrevMonth = () => {
    const [year, month] = filterMonth.split('-').map(Number);
    let newYear = year;
    let newMonth = month - 1;
    if (newMonth < 1) {
      newMonth = 12;
      newYear -= 1;
    }
    setFilterMonth(`${newYear}-${String(newMonth).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [year, month] = filterMonth.split('-').map(Number);
    let newYear = year;
    let newMonth = month + 1;
    if (newMonth > 12) {
      newMonth = 1;
      newYear += 1;
    }
    setFilterMonth(`${newYear}-${String(newMonth).padStart(2, '0')}`);
  };

  const handleBranchChange = (newBranch: string) => {
    setActiveBranch(newBranch);
  };

  const handleAddSubmit = async (expenseData: {
    title: string;
    category: 'FIXED' | 'VARIABLE';
    amount: number;
    date: string;
    branch: string;
    memo: string;
  }) => {
    await handleAddExpense(expenseData);
    setShowAddModal(false);
  };

  return (
    <div className="space-y-6">
      {/* 캘린더 조작 헤더 패널 */}
      <ExpenseCalendarHeader
        isHQAuth={!!isHQAuth}
        activeBranch={activeBranch}
        onBranchChange={handleBranchChange}
        branches={branches}
        filterMonth={filterMonth}
        onPrevMonth={handlePrevMonth}
        onNextMonth={handleNextMonth}
        onOpenAddModal={() => setShowAddModal(true)}
      />

      {/* 요약 카드 */}
      <ExpenseSummaryCards summary={summary} monthLabel={filterMonth} />

      {/* 달력 그리드 */}
      <ExpenseCalendarGrid
        expenses={expenses}
        filterMonth={filterMonth}
        onDeleteExpense={handleDeleteExpense}
      />

      {/* 수동 지출 등록 모달 */}
      <ExpenseAddModal
        isOpen={showAddModal}
        onClose={() => setShowAddModal(false)}
        onSubmit={handleAddSubmit}
        isHQAuth={!!isHQAuth}
        branches={branches}
        defaultBranch={activeBranch !== '전체' ? activeBranch : '본사'}
        appUserBranch={appUser?.branch ?? undefined}
      />
    </div>
  );
}

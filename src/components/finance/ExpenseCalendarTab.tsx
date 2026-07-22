"use client";

import React, { useState, useEffect } from 'react';
import { collection, getDocs } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useExpenseDashboard } from '@/hooks/useExpenseDashboard';
import ExpenseSummaryCards from './ExpenseSummaryCards';
import ExpenseCalendarGrid from './ExpenseCalendarGrid';
import { ChevronLeft, ChevronRight, Plus, X, Landmark } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";

export default function ExpenseCalendarTab() {
    const { t } = useLanguage();
  const { appUser } = useAuth();
  const {
    loading,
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
  const [form, setForm] = useState({ title: '', category: 'FIXED' as 'FIXED' | 'VARIABLE', amount: '', date: new Date().toISOString().slice(0, 10), branch: '본사', memo: '' });

  const isHQAuth = appUser?.role === 'master' || appUser?.role === 'admin' || appUser?.branch === 'HQ' || appUser?.branch === '본사' || appUser?.custom_permissions?.canViewAllBranches;

  // 지사 직원은 자기 지점으로 지출 등록 폼 고정
  useEffect(() => {
    if (!isHQAuth && appUser?.branch) {
      setForm(f => ({ ...f, branch: appUser.branch }));
    }
  }, [isHQAuth, appUser]);

  // 지점 목록 동적 로드 (권한 에러 방지를 위해 공인 API 사용)
  useEffect(() => {
    const loadBranches = async () => {
      if (!appUser?.company_code) return;
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        const res = await fetch("/api/companies/branches", {
          headers: { "Authorization": "Bearer " + token }
        });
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
  }, [appUser?.company_code]);

  // 이전 달/다음 달 이동
  const handlePrevMonth = () => {
    const [year, month] = filterMonth.split('-').map(Number);
    const prevDate = new Date(year, month - 2, 1);
    setFilterMonth(prevDate.toISOString().slice(0, 7));
  };

  const handleNextMonth = () => {
    const [year, month] = filterMonth.split('-').map(Number);
    const nextDate = new Date(year, month, 1);
    setFilterMonth(nextDate.toISOString().slice(0, 7));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title || !form.amount || !form.date) {
      toast.error("필수 정보를 모두 입력해 주세요.");
      return;
    }
    await handleAddExpense({
      title: form.title,
      category: form.category,
      amount: Number(form.amount),
      date: form.date,
      branch: form.branch,
      memo: form.memo || ''
    });
    setShowAddModal(false);
    setForm({ title: '', category: 'FIXED', amount: '', date: new Date().toISOString().slice(0, 10), branch: activeBranch !== '전체' ? activeBranch : '본사', memo: '' });
  };

  // 년월 표시 포맷
  const [y, m] = filterMonth.split('-');
  const displayMonth = `${y}년 ${Number(m)}월`;

  return (
    <div className="space-y-6">
      {/* 캘린더 조작 헤더 패널 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 p-4 rounded-2xl shadow-sm flex flex-wrap items-center justify-between gap-4">
        {/* 지점 필터 및 일자 이동 */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 text-xs font-bold text-gray-500">
            <Landmark className="w-4 h-4 text-indigo-500" />
            {t('지점 필터:')}</div>
          <select
            disabled={!isHQAuth}
            value={activeBranch}
            onChange={e => {
              setActiveBranch(e.target.value);
              setForm(prev => ({ ...prev, branch: e.target.value !== '전체' ? e.target.value : '본사' }));
            }}
            className="px-3 py-1.5 border border-gray-350 dark:border-neutral-700 rounded-xl text-xs bg-transparent text-gray-800 dark:text-white focus:outline-none disabled:opacity-80 disabled:cursor-not-allowed"
          >
            {isHQAuth && <option value={t('전체')}>{t('🏢 전체 지점')}</option>}
            <option value={t('본사')}>{t('🏢 본사')}</option>
            {branches.filter(b => b !== '본사').map(b => (
              <option key={b} value={b}>🏢 {b}</option>
            ))}
          </select>
        </div>

        {/* 월 이동 컨트롤 */}
        <div className="flex items-center gap-3">
          <button onClick={handlePrevMonth} className="p-1.5 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg text-gray-500 transition">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-sm font-extrabold text-gray-800 dark:text-white min-w-[90px] text-center">
            {displayMonth}
          </span>
          <button onClick={handleNextMonth} className="p-1.5 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg text-gray-500 transition">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>

        {/* 지출 수동 등록 버튼 */}
        <button
          onClick={() => setShowAddModal(true)}
          className="px-4 py-2 bg-indigo-650 hover:bg-indigo-750 text-white rounded-xl text-xs font-bold transition flex items-center gap-1 shadow-sm"
        >
          <Plus className="w-4 h-4" /> {t('지출 내역 직접 등록')}</button>
      </div>

      {/* 요약 카드 */}
      <ExpenseSummaryCards summary={summary} monthLabel={filterMonth} />

      {/* 달력 그리드 */}
      <ExpenseCalendarGrid
        expenses={expenses}
        filterMonth={filterMonth}
        onDeleteExpense={handleDeleteExpense}
      />

      {/* 수동 지출 등록 모달 */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-md border border-gray-200 dark:border-neutral-800 overflow-hidden">
            <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
              <h3 className="font-extrabold text-base text-gray-900 dark:text-white">{t('💰 신규 지출 내역 추가')}</h3>
              <button onClick={() => setShowAddModal(false)} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div>
                <label className="text-xs text-gray-450 font-bold block mb-1">{t('지출 분류 *')}</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setForm(p => ({ ...p, category: 'FIXED' }))}
                    className={`flex-1 py-2 text-xs font-black rounded-lg border transition ${
                      form.category === 'FIXED'
                        ? 'bg-red-50 border-red-200 text-red-650'
                        : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {t('🔄 고정 지출 (매월 발생)')}</button>
                  <button
                    type="button"
                    onClick={() => setForm(p => ({ ...p, category: 'VARIABLE' }))}
                    className={`flex-1 py-2 text-xs font-black rounded-lg border transition ${
                      form.category === 'VARIABLE'
                        ? 'bg-indigo-50 border-indigo-200 text-indigo-650'
                        : 'border-gray-200 text-gray-500 hover:bg-gray-50'
                    }`}
                  >
                    {t('⚡ 변동 지출 (일시 발생)')}</button>
                </div>
              </div>

              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">{t('지출 내역명 *')}</label>
                <input
                  required
                  type="text"
                  value={form.title}
                  onChange={e => setForm(p => ({ ...p, title: e.target.value }))}
                  placeholder={t('예: 사무실 임대료, 주차비')}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 font-bold block mb-1">{t('지출 금액 (원) *')}</label>
                  <input
                    required
                    type="number"
                    value={form.amount}
                    onChange={e => setForm(p => ({ ...p, amount: e.target.value }))}
                    placeholder={t('예: 1100000')}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-gray-400 font-bold block mb-1">{t('지출 발생일 *')}</label>
                  <input
                    required
                    type="date"
                    value={form.date}
                    onChange={e => setForm(p => ({ ...p, date: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="text-xs text-gray-400 font-bold block mb-1">{t('귀속 지점 *')}</label>
                  {isHQAuth ? (
                    <select
                      value={form.branch}
                      onChange={e => setForm(p => ({ ...p, branch: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white focus:outline-none"
                    >
                      {branches.map(b => (
                        <option key={b} value={b}>{b}</option>
                      ))}
                    </select>
                  ) : (
                    <div className="px-3 py-2.5 border border-gray-200 dark:border-neutral-800 rounded-lg bg-neutral-50 dark:bg-neutral-950 text-xs font-bold text-neutral-600 dark:text-neutral-455">
                      {t('소속 지사 고정: [')}{appUser?.branch}]
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="text-xs text-gray-400 font-bold block mb-1">{t('비고 (선택)')}</label>
                <input
                  type="text"
                  value={form.memo}
                  onChange={e => setForm(p => ({ ...p, memo: e.target.value }))}
                  placeholder={t('추가 설명 기입')}
                  className="w-full px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-2 border border-gray-300 dark:border-neutral-700 rounded-xl text-xs font-bold text-gray-500 hover:bg-gray-50 dark:hover:bg-neutral-800 transition"
                >
                  {t('취소')}</button>
                <button
                  type="submit"
                  className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition shadow-md shadow-indigo-500/20"
                >
                  {t('지출 등록')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

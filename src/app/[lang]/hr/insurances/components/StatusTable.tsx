'use client';

import React, { useState, useMemo } from 'react';
import { Search, RefreshCw, Users, Edit3, X, Check } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { InsuranceStatus, InsuranceStatusState } from '@/lib/hr/insurance/types';
import { formatMonthlyIncome, formatEmployeeName, getInsuranceStatusBadge } from './insuranceView.logic';
import ModalPortal from '@/components/common/ModalPortal';

interface StatusTableProps {
  statuses: InsuranceStatus[];
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onReconcile: () => Promise<void>;
  onUpdateStatus: (payload: Partial<InsuranceStatus> & { uid: string }) => Promise<void>;
}

export default function StatusTable({
  statuses,
  loading,
  error,
  onRefresh,
  onReconcile,
  onUpdateStatus,
}: StatusTableProps) {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState<'ALL' | InsuranceStatusState>('ALL');
  const [editingItem, setEditingItem] = useState<InsuranceStatus | null>(null);
  const [editIncome, setEditIncome] = useState('');
  const [editState, setEditState] = useState<InsuranceStatusState>('ACTIVE');
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => statuses.filter((item) => {
    const matchSearch = !search || item.employee_name?.toLowerCase().includes(search.toLowerCase());
    const matchState = stateFilter === 'ALL' || item.state === stateFilter;
    return matchSearch && matchState;
  }), [statuses, search, stateFilter]);

  const openEdit = (item: InsuranceStatus) => {
    setEditingItem(item);
    setEditIncome(item.standard_monthly_income != null ? String(item.standard_monthly_income) : '');
    setEditState(item.state);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setSubmitting(true);
    try {
      const incomeVal = editIncome.trim() === '' ? null : Number(editIncome);
      await onUpdateStatus({
        uid: editingItem.uid,
        standard_monthly_income: incomeVal != null && !Number.isNaN(incomeVal) ? incomeVal : null,
        state: editState,
      });
      setEditingItem(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('직원명 검색')}
              className="pl-9 pr-3 py-1.5 text-xs rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 outline-none w-48"
            />
          </div>
          <select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value as any)}
            className="px-3 py-1.5 text-xs rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 outline-none"
          >
            <option value="ALL">{t('전체 상태')}</option>
            <option value="ACTIVE">{t('가입')}</option>
            <option value="LOST">{t('상실')}</option>
            <option value="NOT_ENROLLED">{t('미가입')}</option>
          </select>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={onReconcile} disabled={loading} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 disabled:opacity-50">
            <Users className="w-3.5 h-3.5" />
            <span>{t('직원 목록 동기화')}</span>
          </button>
          <button type="button" onClick={onRefresh} disabled={loading} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-800 dark:text-neutral-200 disabled:opacity-50">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('새로고침')}</span>
          </button>
        </div>
      </div>
      {error && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-500 font-bold">{error}</div>}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-neutral-50 dark:bg-neutral-950 text-neutral-400 font-bold border-b border-neutral-100 dark:border-neutral-800">
              <tr>
                <th className="p-3.5">{t('직원명')}</th>
                <th className="p-3.5">{t('고용형태')}</th>
                <th className="p-3.5 text-center">{t('국민')}</th>
                <th className="p-3.5 text-center">{t('건강')}</th>
                <th className="p-3.5 text-center">{t('고용')}</th>
                <th className="p-3.5 text-center">{t('산재')}</th>
                <th className="p-3.5">{t('취득일')}</th>
                <th className="p-3.5">{t('상실일')}</th>
                <th className="p-3.5 text-right">{t('기준 보수월액')}</th>
                <th className="p-3.5 text-center">{t('상태')}</th>
                <th className="p-3.5 text-center">{t('관리')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={11} className="p-8 text-center text-neutral-400">{loading ? t('데이터를 불러오는 중입니다...') : t('등록된 4대보험 가입 정보가 없습니다.')}</td></tr>
              ) : (
                filtered.map((item) => {
                  const badge = getInsuranceStatusBadge(item.state);
                  return (
                    <tr key={item.uid} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/50">
                      <td className="p-3.5 font-bold text-neutral-800 dark:text-neutral-200">{formatEmployeeName(item.employee_name)}</td>
                      <td className="p-3.5 text-neutral-500">{item.work_type || '-'}</td>
                      <td className="p-3.5 text-center">{item.coverage?.pension ? 'O' : '-'}</td>
                      <td className="p-3.5 text-center">{item.coverage?.health ? 'O' : '-'}</td>
                      <td className="p-3.5 text-center">{item.coverage?.employment ? 'O' : '-'}</td>
                      <td className="p-3.5 text-center">{item.coverage?.industrial ? 'O' : '-'}</td>
                      <td className="p-3.5 text-neutral-500">{item.acquired_at || '-'}</td>
                      <td className="p-3.5 text-neutral-500">{item.lost_at || '-'}</td>
                      <td className="p-3.5 text-right font-medium">{formatMonthlyIncome(item.standard_monthly_income)}</td>
                      <td className="p-3.5 text-center">
                        <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${badge.variant === 'active' ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' : badge.variant === 'lost' ? 'bg-neutral-500/10 text-neutral-500 border border-neutral-500/20' : 'bg-amber-500/10 text-amber-500 border border-amber-500/20'}`}>
                          {badge.variant === 'active' ? t('가입') : badge.variant === 'lost' ? t('상실') : t('미가입')}
                        </span>
                      </td>
                      <td className="p-3.5 text-center">
                        <button type="button" onClick={() => openEdit(item)} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-blue-500">
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      {editingItem && (
        <ModalPortal>
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold">{t('보험 정보 수정')} - {editingItem.employee_name}</h3>
              <button type="button" onClick={() => setEditingItem(null)} className="p-1 rounded-lg hover:bg-neutral-100">
                <X className="w-4 h-4 text-neutral-400" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div>
                <label className="block text-neutral-400 mb-1">{t('기준 보수월액 (원)')}</label>
                <input type="number" value={editIncome} onChange={(e) => setEditIncome(e.target.value)} placeholder={t('숫자만 입력')} className="w-full p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 outline-none" />
              </div>
              <div>
                <label className="block text-neutral-400 mb-1">{t('상태')}</label>
                <select value={editState} onChange={(e) => setEditState(e.target.value as InsuranceStatusState)} className="w-full p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 outline-none">
                  <option value="ACTIVE">{t('가입')}</option>
                  <option value="LOST">{t('상실')}</option>
                  <option value="NOT_ENROLLED">{t('미가입')}</option>
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingItem(null)} className="px-3 py-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 font-bold">{t('취소')}</button>
                <button type="submit" disabled={submitting} className="px-4 py-1.5 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  <span>{t('저장')}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}
    </div>
  );
}

'use client';

import React, { useState, useMemo } from 'react';
import { AlertTriangle, RefreshCw, Edit3, X, Check } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { InsuranceEvent, InsuranceStatus, InsuranceFilingState } from '@/lib/hr/insurance/types';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';
import { formatMonthlyIncome, formatEmployeeName, getEventTypeBadge, getFilingStateBadge, determineBanner } from './insuranceView.logic';
import FilingDownload from './FilingDownload';
import ModalPortal from '@/components/common/ModalPortal';
import AgencyChips from '../filing/AgencyChips';

interface EventsTableProps {
  events: InsuranceEvent[]; statuses: InsuranceStatus[]; profile: HrFilingProfile | null;
  loading: boolean; error: string | null; onRefresh: () => Promise<void>;
  onUpdateEventState: (id: string, filing_state: InsuranceFilingState) => Promise<void>;
  onUpdateStatus: (payload: Partial<InsuranceStatus> & { uid: string }) => Promise<void>;
  onExportCsv: () => Promise<void>; onExportExcel: () => Promise<void>; onPrint: () => void;
  onSaveProfile: (profile: HrFilingProfile) => Promise<void>; eventMarks?: Parameters<typeof AgencyChips>[0]['marks'];
}

export default function EventsTable({
  events, statuses, profile, loading, error, onRefresh,
  onUpdateEventState, onUpdateStatus, onExportCsv, onExportExcel, onPrint, onSaveProfile, eventMarks,
}: EventsTableProps) {
  const { t } = useLanguage();
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'ACQUIRE' | 'LOSE'>('ALL');
  const [stateFilter, setStateFilter] = useState<'ALL' | InsuranceFilingState>('ALL');
  const [editingItem, setEditingItem] = useState<InsuranceEvent | null>(null);
  const [editIncome, setEditIncome] = useState('');
  const [editDate, setEditDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const statusMap = useMemo(() => {
    const map = new Map<string, InsuranceStatus>();
    for (const s of statuses) map.set(s.uid, s);
    return map;
  }, [statuses]);

  const banner = determineBanner({ layoutVerified: false });

  const filtered = useMemo(() => events.filter((ev) => {
    const matchType = typeFilter === 'ALL' || ev.type === typeFilter;
    const matchState = stateFilter === 'ALL' || ev.filing_state === stateFilter;
    return matchType && matchState;
  }), [events, typeFilter, stateFilter]);

  const openEdit = (ev: InsuranceEvent) => {
    setEditingItem(ev);
    const s = statusMap.get(ev.uid);
    setEditIncome(s?.standard_monthly_income != null ? String(s.standard_monthly_income) : '');
    setEditDate(ev.event_date || '');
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
        ...(editingItem.type === 'LOSE' ? { lost_at: editDate } : { acquired_at: editDate }),
      });
      setEditingItem(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {banner.showBanner && (
        <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex items-start gap-3 text-xs">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <div className="space-y-0.5 text-amber-700 dark:text-amber-400">
            <p className="font-bold">{t('※ 세무사 검증 전 참고용 — 신고에 사용 금지 (layoutVerified: false)')}</p>
            <p className="text-[11px] text-amber-600/90 dark:text-amber-400/90">{t('주민등록번호는 저장되지 않습니다. 다운로드 후 직접 입력하세요')}</p>
          </div>
        </div>
      )}
      <FilingDownload profile={profile} onExportCsv={onExportCsv} onExportExcel={onExportExcel} onPrint={onPrint} onSaveProfile={onSaveProfile} disabled={loading || events.length === 0} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl bg-neutral-100 dark:bg-neutral-800 p-0.5 text-xs">
            <button type="button" onClick={() => setTypeFilter('ALL')} className={`px-3 py-1 rounded-lg font-bold ${typeFilter === 'ALL' ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 shadow-sm' : 'text-neutral-500'}`}>{t('전체 구분')}</button>
            <button type="button" onClick={() => setTypeFilter('ACQUIRE')} className={`px-3 py-1 rounded-lg font-bold ${typeFilter === 'ACQUIRE' ? 'bg-white dark:bg-neutral-900 text-blue-600 shadow-sm' : 'text-neutral-500'}`}>{t('취득')}</button>
            <button type="button" onClick={() => setTypeFilter('LOSE')} className={`px-3 py-1 rounded-lg font-bold ${typeFilter === 'LOSE' ? 'bg-white dark:bg-neutral-900 text-orange-600 shadow-sm' : 'text-neutral-500'}`}>{t('상실')}</button>
          </div>
          <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value as any)} className="px-3 py-1.5 text-xs rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 outline-none">
            <option value="ALL">{t('전체 상태')}</option>
            <option value="DRAFT">{t('초안')}</option>
            <option value="EXPORTED">{t('다운로드완료')}</option>
            <option value="FILED">{t('신고완료')}</option>
          </select>
        </div>
        <button type="button" onClick={onRefresh} disabled={loading} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold rounded-xl bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 text-neutral-800 dark:text-neutral-200 disabled:opacity-50">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{t('새로고침')}</span>
        </button>
      </div>
      {error && <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-xl text-xs text-red-500 font-bold">{error}</div>}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-neutral-50 dark:bg-neutral-950 text-neutral-400 font-bold border-b border-neutral-100 dark:border-neutral-800">
              <tr>
                <th className="p-3.5">{t('구분')}</th>
                <th className="p-3.5">{t('성명')}</th>
                <th className="p-3.5">{t('신고일자')}</th>
                <th className="p-3.5 text-right">{t('기준 보수월액')}</th>
                <th className="p-3.5">{t('사유코드')}</th>
                <th className="p-3.5 text-center">{t('상태')}</th>
                <th className="p-3.5 text-center">{t('관리')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
              {filtered.length === 0 ? (
                <tr><td colSpan={7} className="p-8 text-center text-neutral-400">{loading ? t('데이터를 불러오는 중입니다...') : t('신고 대상 내역이 없습니다.')}</td></tr>
              ) : (
                filtered.map((ev) => {
                  const s = statusMap.get(ev.uid);
                  const typeBadge = getEventTypeBadge(ev.type);
                  const stateBadge = getFilingStateBadge(ev.filing_state);
                  return (
                    <tr key={ev.id} className="hover:bg-neutral-50/50 dark:hover:bg-neutral-800/50">
                      <td className="p-3.5">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${typeBadge.variant === 'acquire' ? 'bg-blue-500/10 text-blue-500 border border-blue-500/20' : 'bg-orange-500/10 text-orange-500 border border-orange-500/20'}`}>
                          {typeBadge.variant === 'acquire' ? t('취득신고') : t('상실신고')}
                        </span>
                      </td>
                      <td className="p-3.5 font-bold text-neutral-800 dark:text-neutral-200">{formatEmployeeName(ev.employee_name)}</td>
                      <td className="p-3.5 text-neutral-500">{ev.event_date}</td>
                      <td className="p-3.5 text-right font-medium">{ev.type === 'ACQUIRE' ? formatMonthlyIncome(s?.standard_monthly_income) : '-'}</td>
                      <td className="p-3.5 text-neutral-500">{ev.reason_code || '-'}</td>
                      <td className="p-3.5 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            const nextState = ev.filing_state === 'DRAFT' ? 'FILED' : 'DRAFT';
                            onUpdateEventState(ev.id, nextState);
                          }}
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${stateBadge.variant === 'filed' ? 'bg-emerald-500/10 text-emerald-500 border border-emerald-500/20' : stateBadge.variant === 'exported' ? 'bg-blue-500/10 text-blue-500 border border-blue-500/20' : 'bg-yellow-500/10 text-yellow-600 border border-yellow-500/20'}`}
                        >
                          {stateBadge.variant === 'filed' ? t('신고완료') : stateBadge.variant === 'exported' ? t('다운로드완료') : t('초안')}
                        </button>
                        <AgencyChips eventId={ev.id} marks={eventMarks ?? []} />
                      </td>
                      <td className="p-3.5 text-center">
                        <button type="button" onClick={() => openEdit(ev)} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-blue-500">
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
              <h3 className="text-sm font-bold">{t('신고 정보 수정')} - {editingItem.employee_name}</h3>
              <button type="button" onClick={() => setEditingItem(null)} className="p-1 rounded-lg hover:bg-neutral-100">
                <X className="w-4 h-4 text-neutral-400" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-3 text-xs">
              <div>
                <label className="block text-neutral-400 mb-1">{t('신고일자 (YYYY-MM-DD)')}</label>
                <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} className="w-full p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 outline-none" />
              </div>
              {editingItem.type === 'ACQUIRE' && (
                <div>
                  <label className="block text-neutral-400 mb-1">{t('기준 보수월액 (원)')}</label>
                  <input type="number" value={editIncome} onChange={(e) => setEditIncome(e.target.value)} placeholder={t('숫자만 입력')} className="w-full p-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 outline-none" />
                </div>
              )}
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

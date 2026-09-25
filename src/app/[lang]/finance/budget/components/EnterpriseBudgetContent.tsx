"use client";

import React from 'react';
import { Wallet, Plus, AlertTriangle, Settings, ArrowRight, CheckSquare } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useBudgetControl } from '@/hooks/useBudgetControl';
import BudgetModal from '@/components/finance/BudgetModal';
import BudgetPolicyModal from '@/components/finance/budget/BudgetPolicyModal';
import BudgetMatrixTable from '@/components/finance/budget/BudgetMatrixTable';
import BudgetEntriesPanel from '@/components/finance/budget/BudgetEntriesPanel';

export default function EnterpriseBudgetContent() {
  const { t, formatCurrency } = useLanguage();
  const {
    year, setYear, month, setMonth, data, policyData, isLoading, isForbidden, error,
    isSubmitting, showAllocateModal, setShowAllocateModal, showPolicyModal, setShowPolicyModal,
    panelMode, setPanelMode, selectedDeptId, setSelectedDeptId, selectedDeptName, setSelectedDeptName,
    editingLine, setEditingLine, fetchBudget, allocateBudget, updatePolicy, assignEntries,
    markReviewedEntries, fetchPrevYearLine,
  } = useBudgetControl();

  if (isForbidden) {
    return (
      <div className="p-8 flex items-center justify-center h-full min-h-[50vh]">
        <div className="bg-white dark:bg-neutral-900 p-8 rounded-xl shadow-xs text-center border border-neutral-200 dark:border-neutral-800">
          <AlertTriangle className="w-12 h-12 text-red-500 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
          <p className="text-xs text-neutral-500">{t('예산 관리 화면은 재무 관리자 또는 부서장만 접근할 수 있습니다.')}</p>
        </div>
      </div>
    );
  }

  const currentYearNum = Number(year) || 2026;
  const yearOptions = [currentYearNum - 2, currentYearNum - 1, currentYearNum, currentYearNum + 1, currentYearNum + 2].map(String);
  const selectedMonthNum = Number(month.slice(5)) || 1;
  const monthOptions = Array.from({ length: 12 }, (_, i) => i + 1);

  const openLineDetail = (deptId: string | null, name: string) => {
    setSelectedDeptId(deptId); setSelectedDeptName(name); setPanelMode('LINE_DETAIL');
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white text-xs">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Wallet className="w-5 h-5 text-indigo-500" /> {t('부서별 예산 집행')}
          </h2>
          <div className="flex items-center gap-1.5 font-sans">
            <select value={year} onChange={(e) => setYear(e.target.value)} className="px-2.5 py-1.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl font-bold">
              {yearOptions.map(y => <option key={y} value={y}>{y}{t('년')}</option>)}
            </select>
            <select value={selectedMonthNum} onChange={(e) => setMonth(`${year}-${String(e.target.value).padStart(2, '0')}`)} className="px-2 py-1.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl font-bold">
              {monthOptions.map(m => <option key={m} value={m}>{m}{t('월')}</option>)}
            </select>
          </div>
        </div>

        {data?.can_write && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowPolicyModal(true)} className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl font-bold flex items-center gap-1.5 transition">
              <Settings className="w-4 h-4 text-neutral-500" /> {t('예산 설정')}
            </button>
            <button type="button" onClick={() => { setEditingLine(null); setShowAllocateModal(true); }} className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> {t('예산 할당')}
            </button>
          </div>
        )}
      </div>

      {isLoading && !data ? (
        <div className="h-40 flex items-center justify-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-indigo-600" />
        </div>
      ) : error && !data ? (
        <div className="p-8 text-center text-rose-500 space-y-2">
          <p>{t('예산을 불러오지 못했습니다')}</p>
          <button type="button" onClick={() => fetchBudget()} className="px-3 py-1.5 bg-neutral-100 rounded-lg text-xs font-bold text-neutral-800">{t('다시 시도')}</button>
        </div>
      ) : data && (
        <>
          {/* 전사 예산 집행률 카드 */}
          <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
            <div className="flex justify-between items-center font-bold">
              <span className="text-sm">
                {t('전사 예산 집행률')} {data.totals.rate != null ? `${data.totals.rate}%` : `(${t('한도 미설정')})`}
              </span>
              <span className="text-indigo-600 dark:text-indigo-400 font-mono">
                {formatCurrency(data.totals.actual)} / {formatCurrency(data.totals.total_allocated)}
              </span>
            </div>
            <div className="w-full h-3 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden" role="progressbar" aria-valuenow={data.totals.rate ?? 0} aria-valuetext={`${data.totals.rate ?? 0}% 집행`}>
              <div style={{ width: `${Math.min(100, data.totals.rate ?? 0)}%` }} className={`h-full transition-all duration-500 ${(data.totals.rate ?? 0) >= 100 ? 'bg-rose-500' : (data.totals.rate ?? 0) >= 80 ? 'bg-amber-500' : 'bg-indigo-600'}`} />
            </div>
            <div className="flex flex-wrap justify-between text-[11px] text-neutral-500 pt-1 font-medium gap-2">
              <span>{t('대기(미확정 전표)')}: <button type="button" onClick={() => setPanelMode('PENDING')} className="font-mono text-indigo-600 hover:underline">{formatCurrency(data.totals.pending)}</button></span>
              <span>{t('예산 계정')} {data.controlled_accounts.length}{t('개 기준 · 급여·감가상각 등 제외 계정은 아래 표에만 표시')}</span>
            </div>
          </div>

          {/* 미배정 & 사후 검토 카드 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.unassigned && (
              <div className="bg-amber-50/60 dark:bg-amber-950/20 p-4 rounded-2xl border border-amber-200 dark:border-amber-800/60 flex items-center justify-between">
                <div>
                  <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" /> {t('미배정')} {data.unassigned.count}{t('건')} · {formatCurrency(data.unassigned.amount)}
                  </div>
                  <p className="text-[11px] text-amber-700/80 dark:text-amber-400/80 mt-0.5">{t('집행률에 포함되지 않습니다.')} ({t('부서 없음')} {data.unassigned.by_reason.NO_DEPARTMENT} · {t('삭제된 부서')} {data.unassigned.by_reason.UNKNOWN_DEPARTMENT} · {t('예산 미편성')} {data.unassigned.by_reason.NO_BUDGET_FOR_YEAR})</p>
                </div>
                {data.can_write && (
                  <button type="button" onClick={() => setPanelMode('UNASSIGNED')} className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shrink-0 flex items-center gap-1">
                    {t('옮기기')} <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
            {data.post_review_count != null && data.post_review_count > 0 && (
              <div className="bg-emerald-50/60 dark:bg-emerald-950/20 p-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-between">
                <div>
                  <div className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                    <CheckSquare className="w-4 h-4" /> {t('간이지출 사후 검토 대기')} {data.post_review_count}{t('건')}
                  </div>
                  <p className="text-[11px] text-emerald-700/80 dark:text-emerald-400/80 mt-0.5">{t('재무 담당자의 확인이 필요한 간이지출입니다.')}</p>
                </div>
                {data.can_write && (
                  <button type="button" onClick={() => setPanelMode('POST_REVIEW')} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold shrink-0 flex items-center gap-1">
                    {t('검토')} <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 부서 카드 그리드 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.lines.map((line) => {
              const pct = line.rate ?? 0;
              const isBlock = line.level === 'BLOCK', isWarn = line.level === 'WARN', isNotify = line.level === 'NOTIFY';
              return (
                <div key={line.id} onClick={line.legacy ? undefined : () => openLineDetail(line.dept_id, line.department)} className={`bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs transition ${line.legacy ? '' : 'cursor-pointer hover:border-indigo-300 dark:hover:border-indigo-700'}`}>
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-sm">{line.branch ? `${line.branch} · ` : ''}{line.department}</span>
                    <div className="flex items-center gap-2">
                      {!line.legacy && data.can_write && (
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); setEditingLine(line); setShowAllocateModal(true); }}
                          className="px-2 py-0.5 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-md transition"
                        >
                          {t('수정')}
                        </button>
                      )}
                      <span className={`font-mono text-xs font-bold ${isBlock || isWarn ? 'text-rose-500' : isNotify ? 'text-amber-500' : 'text-indigo-600'}`}>
                        {line.legacy ? t('옛 예산(부서 미연결)') : isBlock ? `${pct}% ${t('차단 중')}` : isWarn ? `${pct}% ${t('초과')}` : isNotify ? `${pct}% ⚠` : line.total_allocated === 0 ? t('한도 미설정') : `${pct}%`}
                      </span>
                    </div>
                  </div>
                  <div className="w-full h-2.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden" role="progressbar" aria-valuenow={pct} aria-valuetext={`${pct}%`}>
                    <div style={{ width: `${Math.min(100, pct)}%` }} className={`h-full transition-all duration-500 ${isBlock || isWarn ? 'bg-rose-500' : isNotify ? 'bg-amber-500' : 'bg-gradient-to-r from-indigo-500 to-purple-600'}`} />
                  </div>
                  <div className="flex justify-between text-xs pt-1 text-neutral-400">
                    <span>{t('실적')} <strong>{formatCurrency(line.actual)}</strong> · {t('한도')} <strong>{formatCurrency(line.total_allocated)}</strong></span>
                    {line.block_from_pct != null && <span>{t('차단')} {line.block_from_pct}%{t('부터')}</span>}
                  </div>
                  {line.legacy && <p className="text-[11px] text-amber-600 dark:text-amber-400">{t('할당에서 부서를 고르면 연결됩니다')}</p>}
                </div>
              );
            })}
          </div>

          {/* 부서 × 계정 실적 표 */}
          <BudgetMatrixTable data={data} month={month} onSelectCell={(deptId, deptName) => openLineDetail(deptId, deptName)} />
        </>
      )}

      {/* 모달 및 드로어 */}
      <BudgetModal isOpen={showAllocateModal} onClose={() => setShowAllocateModal(false)} year={year} departments={policyData?.me.departments || []} controlledAccounts={policyData?.policy.controlled_accounts || data?.controlled_accounts || []} initialData={editingLine} onAllocate={allocateBudget} fetchPrevYearLine={fetchPrevYearLine} isSubmitting={isSubmitting} />
      <BudgetPolicyModal isOpen={showPolicyModal} onClose={() => setShowPolicyModal(false)} policyData={policyData} onSave={updatePolicy} isSubmitting={isSubmitting} />
      <BudgetEntriesPanel isOpen={panelMode !== null} onClose={() => setPanelMode(null)} mode={panelMode} year={year} departmentId={selectedDeptId} deptName={selectedDeptName} canWrite={!!data?.can_write} departments={policyData?.me.departments || []} onAssign={assignEntries} onMarkReviewed={markReviewedEntries} />
    </div>
  );
}

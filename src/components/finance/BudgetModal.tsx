"use client";

import React, { useState, useEffect } from 'react';
import { X, Plus, Trash2, Download } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { BudgetLineInfo } from '@/hooks/useBudgetControl';
import ModalPortal from '@/components/common/ModalPortal';
import { findAccount } from '@/lib/finance/accountChart';
import { toast } from 'sonner';

interface BudgetModalProps {
  isOpen: boolean; onClose: () => void; year: string;
  departments: Array<{ id: string; name: string; branch: string | null }>;
  controlledAccounts: string[]; initialData?: BudgetLineInfo | null;
  onAllocate: (payload: any) => Promise<boolean>;
  fetchPrevYearLine: (deptId: string, prevYear: string) => Promise<any>;
  isSubmitting: boolean;
}

function parseAccountLimits(accounts?: Array<{
  code: string; controlled?: boolean;
  limit?: { amount: number; period: 'MONTH' | 'YEAR'; block_from_pct?: number | null; inactive?: boolean } | null;
}>) {
  if (!accounts) return [];
  return accounts
    .filter(a => a.controlled && a.limit && !a.limit.inactive && a.limit.amount > 0)
    .map(a => ({
      code: a.code,
      amount: a.limit!.amount,
      period: a.limit!.period,
      block_from_pct: a.limit!.block_from_pct ?? null,
    }));
}

export default function BudgetModal({
  isOpen, onClose, year, departments, controlledAccounts, initialData,
  onAllocate, fetchPrevYearLine, isSubmitting,
}: BudgetModalProps) {
  const { t, formatCurrency } = useLanguage();
  const [deptId, setDeptId] = useState<string>('COMMON');
  const [totalAllocated, setTotalAllocated] = useState<number>(0);
  const [enableBlock, setEnableBlock] = useState<boolean>(false);
  const [blockPct, setBlockPct] = useState<number>(110);
  const [limits, setLimits] = useState<Array<{ code: string; amount: number; period: 'MONTH' | 'YEAR'; block_from_pct: number | null }>>([]);
  const [prevLoading, setPrevLoading] = useState<boolean>(false);

  useEffect(() => {
    if (initialData) {
      setDeptId(initialData.dept_id || 'COMMON');
      setTotalAllocated(initialData.total_allocated);
      setEnableBlock(initialData.block_from_pct != null);
      setBlockPct(initialData.block_from_pct || 110);
      setLimits(parseAccountLimits(initialData.accounts));
    } else {
      setDeptId(departments.length > 0 ? departments[0].id : 'COMMON');
      setTotalAllocated(0);
      setEnableBlock(false);
      setBlockPct(110);
      setLimits([]);
    }
  }, [initialData, departments, isOpen]);

  if (!isOpen) return null;

  const handleLoadPrev = async (mode: 'BUDGET' | 'ACTUAL') => {
    setPrevLoading(true);
    const prevYear = String(Number(year) - 1);
    const prevLine = await fetchPrevYearLine(deptId, prevYear);
    if (!prevLine) {
      toast.info(t('작년 자료 없음'));
    } else {
      setTotalAllocated(mode === 'BUDGET' ? prevLine.total_allocated : prevLine.actual);
      if (prevLine.accounts) {
        setLimits(parseAccountLimits(prevLine.accounts));
      }
    }
    setPrevLoading(false);
  };

  const addLimitRow = () => {
    const available = controlledAccounts.find(c => !limits.some(l => l.code === c)) || controlledAccounts[0] || '813';
    setLimits(prev => [...prev, { code: available, amount: 1000000, period: 'MONTH', block_from_pct: null }]);
  };

  const removeLimitRow = (idx: number) => setLimits(prev => prev.filter((_, i) => i !== idx));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const acctLimitsRecord: Record<string, any> = {};
    limits.forEach(lim => {
      if (lim.code && lim.amount > 0) {
        acctLimitsRecord[lim.code] = { amount: lim.amount, period: lim.period, block_from_pct: lim.block_from_pct };
      }
    });
    await onAllocate({
      type: 'ALLOCATION', year, dept_id: deptId, total_allocated: Number(totalAllocated) || 0,
      block_from_pct: enableBlock ? Number(blockPct) || 110 : null, account_limits: acctLimitsRecord,
    });
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-2xs">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full max-w-lg shadow-2xl space-y-4 text-xs text-neutral-800 dark:text-neutral-100 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">{t('예산 할당')} · {year}</h3>
          <button type="button" onClick={onClose} className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"><X className="w-5 h-5" /></button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block font-bold mb-1 text-neutral-700 dark:text-neutral-300">{t('부서')} *</label>
            <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl font-sans">
              {departments.map(d => (
                <option key={d.id} value={d.id}>{d.branch ? `${d.branch} · ` : ''}{d.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={() => handleLoadPrev('BUDGET')} disabled={prevLoading} className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 rounded-xl font-medium flex items-center gap-1 text-[11px]">
              <Download className="w-3.5 h-3.5" /> {t('작년 예산 불러오기')}
            </button>
            <button type="button" onClick={() => handleLoadPrev('ACTUAL')} disabled={prevLoading} className="px-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 rounded-xl font-medium flex items-center gap-1 text-[11px]">
              <Download className="w-3.5 h-3.5" /> {t('작년 실적 불러오기')}
            </button>
          </div>

          <div>
            <label className="block font-bold mb-1 text-neutral-700 dark:text-neutral-300">{t('연 한도')} * ({t('원')})</label>
            <input type="number" required min={0} value={totalAllocated} onChange={(e) => setTotalAllocated(Number(e.target.value))} className="w-full px-3 py-2 bg-neutral-50 dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl font-mono" />
          </div>

          <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-xl space-y-1.5 border border-neutral-200 dark:border-neutral-700">
            <div className="flex items-center gap-2">
              <input type="checkbox" id="budget-block-chk" checked={enableBlock} onChange={(e) => setEnableBlock(e.target.checked)} />
              <label htmlFor="budget-block-chk" className="font-bold cursor-pointer">{t('차단')} :</label>
              <input type="number" min={50} max={300} disabled={!enableBlock} value={blockPct} onChange={(e) => setBlockPct(Number(e.target.value))} className="w-16 px-2 py-1 text-center bg-white dark:bg-neutral-800 border rounded font-mono" />
              <span>{t('% 부터 지출결의서 기안 차단')}</span>
            </div>
            <p className="text-[11px] text-neutral-400 pl-5">{t('(80% 알림·100% 경고는 항상 켜짐)')}</p>
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="font-bold text-neutral-700 dark:text-neutral-300">{t('계정별 한도 (선택)')}</label>
              <button type="button" onClick={addLimitRow} className="text-indigo-600 hover:underline flex items-center gap-0.5 text-[11px]">
                <Plus className="w-3.5 h-3.5" /> {t('+ 계정 한도 추가')}
              </button>
            </div>
            <div className="space-y-2">
              {limits.map((lim, idx) => (
                <div key={idx} className="flex items-center gap-1.5 p-2 bg-neutral-50 dark:bg-neutral-800/40 rounded-xl border border-neutral-200 dark:border-neutral-700">
                  <select value={lim.code} onChange={(e) => { const n = [...limits]; n[idx].code = e.target.value; setLimits(n); }} className="px-2 py-1 bg-white dark:bg-neutral-800 border rounded text-[11px]">
                    {controlledAccounts.map(c => <option key={c} value={c}>{c} {findAccount(c)?.name || c}</option>)}
                  </select>
                  <input type="number" min={1} value={lim.amount} onChange={(e) => { const n = [...limits]; n[idx].amount = Number(e.target.value); setLimits(n); }} className="w-24 px-2 py-1 bg-white dark:bg-neutral-800 border rounded font-mono text-[11px]" />
                  <select value={lim.period} onChange={(e) => { const n = [...limits]; n[idx].period = e.target.value as any; setLimits(n); }} className="px-1.5 py-1 bg-white dark:bg-neutral-800 border rounded text-[11px]">
                    <option value="MONTH">{t('월')}</option><option value="YEAR">{t('연')}</option>
                  </select>
                  <button type="button" onClick={() => removeLimitRow(idx)} className="p-1 text-neutral-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                </div>
              ))}
            </div>
          </div>

          {initialData && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
              {t('이미 있는 예산입니다. 저장하면 내용을 모두 바꿉니다.')} ({t('현재 한도')}: {formatCurrency(initialData.total_allocated)} → {formatCurrency(totalAllocated)})
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-bold text-neutral-600 bg-neutral-100 dark:bg-neutral-800 rounded-xl hover:bg-neutral-200">{t('취소')}</button>
            <button type="submit" disabled={isSubmitting} className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl disabled:opacity-50">
              {isSubmitting ? t('저장 중...') : t('저장')}
            </button>
          </div>
        </form>
      </div>
    </div>
  </ModalPortal>
  );
}

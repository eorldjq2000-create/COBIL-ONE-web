"use client";

import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstDateString, toKstYearMonth } from '@/lib/kst';
import { toast } from 'sonner';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export interface BudgetAccountInfo {
  code: string; name: string; controlled: boolean; actual: number; pending: number;
  limit: { amount: number; period: 'MONTH' | 'YEAR'; block_from_pct: number | null; used: number; rate: number | null; level: 'NONE' | 'NOTIFY' | 'WARN' | 'BLOCK'; inactive: boolean } | null;
}
export interface BudgetLineInfo {
  id: string; dept_id: string | null; department: string; branch: string | null; legacy: boolean;
  total_allocated: number; block_from_pct: number | null; actual: number; pending: number; rate: number | null;
  level: 'NONE' | 'NOTIFY' | 'WARN' | 'BLOCK'; accounts: BudgetAccountInfo[];
}
export interface BudgetSummaryData {
  year: string; month: string; scope: 'ALL' | 'BRANCH' | 'DEPTS'; can_write: boolean; controlled_accounts: string[];
  lines: BudgetLineInfo[];
  unassigned: { amount: number; count: number; by_reason: { NO_DEPARTMENT: number; UNKNOWN_DEPARTMENT: number; NO_BUDGET_FOR_YEAR: number }; by_department: Array<{ dept_id: string; department: string; amount: number }> } | null;
  post_review_count: number | null;
  totals: { total_allocated: number; actual: number; pending: number; rate: number | null };
}
export interface BudgetPolicyData {
  policy: { controlled_accounts: string[]; quick_expense: { single_max: number; monthly_max: number }; is_default: boolean };
  me: { departments: Array<{ id: string; name: string; branch: string | null }>; can_choose_any: boolean; suggested_id: string | null };
}
export type PanelMode = 'LINE_DETAIL' | 'UNASSIGNED' | 'PENDING' | 'POST_REVIEW' | null;

export function useBudgetControl() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const currentKstYear = toKstDateString().slice(0, 4);
  const currentKstMonth = toKstYearMonth();

  const [year, setYearState] = useState<string>(currentKstYear);
  const [month, setMonth] = useState<string>(currentKstMonth);
  const [data, setData] = useState<BudgetSummaryData | null>(null);
  const [policyData, setPolicyData] = useState<BudgetPolicyData | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isForbidden, setIsForbidden] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const [showAllocateModal, setShowAllocateModal] = useState<boolean>(false);
  const [showPolicyModal, setShowPolicyModal] = useState<boolean>(false);
  const [panelMode, setPanelMode] = useState<PanelMode>(null);
  const [selectedDeptId, setSelectedDeptId] = useState<string | null>(null);
  const [selectedDeptName, setSelectedDeptName] = useState<string | null>(null);
  const [editingLine, setEditingLine] = useState<BudgetLineInfo | null>(null);

  const activeRef = useRef(true);
  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; };
  }, []);

  const setYear = useCallback((newYear: string) => {
    setYearState(newYear);
    setMonth(newYear === currentKstYear ? currentKstMonth : `${newYear}-12`);
  }, [currentKstYear, currentKstMonth]);

  const fetchBudget = useCallback(async (targetYear?: string, targetMonth?: string) => {
    if (!appUser?.company_code) return;
    const y = targetYear || year, m = targetMonth || month;
    setIsLoading(true);
    setError(null);
    try {
      const res = await v2AuthFetch(`/api/v2/engines/budget?year=${encodeURIComponent(y)}&month=${encodeURIComponent(m)}`, {
        headers: { 'x-company-id': appUser.company_code },
      });
      if (!activeRef.current) return;
      if (res.status === 403) {
        setIsForbidden(true); setData(null); setIsLoading(false); return;
      }
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Failed to fetch budget');
      }
      const json: BudgetSummaryData = await res.json();
      if (!activeRef.current) return;
      setIsForbidden(false); setData(json);
    } catch (err: any) {
      if (!activeRef.current) return;
      setError(err.message || 'Error');
    } finally {
      if (activeRef.current) setIsLoading(false);
    }
  }, [appUser?.company_code, year, month]);

  const fetchPolicy = useCallback(async () => {
    if (!appUser?.company_code) return;
    try {
      const res = await fetch('/api/finance/budget/policy');
      if (res.ok && activeRef.current) setPolicyData(await res.json());
    } catch (err) {
      console.error('fetchPolicy error:', err);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchBudget();
    fetchPolicy();
  }, [fetchBudget, fetchPolicy]);

  const allocateBudget = async (payload: any) => {
    setIsSubmitting(true);
    try {
      const res = await v2AuthFetch('/api/v2/finance/budget-lines', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-company-id': appUser?.company_code || '' },
        body: JSON.stringify(payload),
      });
      const resJson = await res.json().catch(() => ({}));
      if (!res.ok || resJson.error) { toast.error(resJson.error || t('예산 할당 중 오류가 발생했습니다.')); return false; }
      toast.success(t('예산 할당이 완료되었습니다.'));
      await fetchBudget(); setShowAllocateModal(false); setEditingLine(null); return true;
    } catch (err: any) {
      toast.error(err.message || t('예산 할당 중 오류가 발생했습니다.')); return false;
    } finally { setIsSubmitting(false); }
  };

  const updatePolicy = async (payload: any) => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/finance/budget/policy', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
      const resJson = await res.json().catch(() => ({}));
      if (!res.ok || resJson.error) { toast.error(resJson.error || t('예산 설정 저장 중 오류가 발생했습니다.')); return false; }
      toast.success(t('예산 설정이 저장되었습니다.'));
      await fetchPolicy(); await fetchBudget(); setShowPolicyModal(false); return true;
    } catch (err: any) {
      toast.error(err.message || t('예산 설정 저장 중 오류가 발생했습니다.')); return false;
    } finally { setIsSubmitting(false); }
  };

  const assignEntries = async (journal_ids: string[], department_id: string | null) => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/finance/budget/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'ASSIGN', journal_ids, department_id }) });
      const resJson = await res.json().catch(() => ({}));
      if (!res.ok || resJson.error) { toast.error(resJson.error || t('전표 재배정 중 오류가 발생했습니다.')); return false; }
      toast.success(t('전표가 재배정되었습니다.'));
      await fetchBudget(); return true;
    } catch (err: any) {
      toast.error(err.message || t('전표 재배정 중 오류가 발생했습니다.')); return false;
    } finally { setIsSubmitting(false); }
  };

  const markReviewedEntries = async (journal_ids: string[]) => {
    setIsSubmitting(true);
    try {
      const res = await fetch('/api/finance/budget/entries', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'MARK_REVIEWED', journal_ids }) });
      const resJson = await res.json().catch(() => ({}));
      if (!res.ok || resJson.error) { toast.error(resJson.error || t('사후 검토 처리 중 오류가 발생했습니다.')); return false; }
      toast.success(t('사후 검토가 완료되었습니다.'));
      await fetchBudget(); return true;
    } catch (err: any) {
      toast.error(err.message || t('사후 검토 처리 중 오류가 발생했습니다.')); return false;
    } finally { setIsSubmitting(false); }
  };

  const fetchPrevYearLine = async (deptId: string, prevYear: string) => {
    try {
      const res = await v2AuthFetch(`/api/v2/engines/budget?year=${encodeURIComponent(prevYear)}`, {
        headers: { 'x-company-id': appUser?.company_code || '' },
      });
      if (!res.ok) return null;
      const json: BudgetSummaryData = await res.json();
      return json.lines?.find(l => l.dept_id === deptId) || null;
    } catch {
      return null;
    }
  };

  return {
    year, setYear, month, setMonth, data, policyData, isLoading, isForbidden, error,
    isSubmitting, showAllocateModal, setShowAllocateModal, showPolicyModal, setShowPolicyModal,
    panelMode, setPanelMode, selectedDeptId, setSelectedDeptId, selectedDeptName, setSelectedDeptName,
    editingLine, setEditingLine, fetchBudget, fetchPolicy, allocateBudget, updatePolicy,
    assignEntries, markReviewedEntries, fetchPrevYearLine,
  };
}

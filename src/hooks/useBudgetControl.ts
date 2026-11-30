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

  const emptySummary = (y: string, m: string): BudgetSummaryData => ({
    year: y, month: m, scope: 'ALL', can_write: true, controlled_accounts: [], lines: [],
    unassigned: null, post_review_count: 0, totals: { total_allocated: 0, actual: 0, pending: 0, rate: null },
  });

  const fetchBudget = useCallback(async (targetYear?: string, targetMonth?: string) => {
    if (!appUser?.company_code) return;
    const y = targetYear || year, m = targetMonth || month;
    setIsLoading(true); setError(null);
    try {
      const hdrs = { 'x-company-id': appUser.company_code };
      const listRes = await v2AuthFetch('/api/v2/r/budgets?limit=50', { headers: hdrs });
      if (!activeRef.current) return;
      if (listRes.status === 403) { setIsForbidden(true); setData(null); return; }
      const listJson = listRes.ok ? await listRes.json().catch(() => null) : null;
      const rows: Array<{ id?: string }> = Array.isArray(listJson) ? listJson : (listJson?.rows ?? []);
      const firstId = rows.find((r) => typeof r?.id === 'string' && r.id)?.id;
      if (!firstId) { setIsForbidden(false); setData(emptySummary(y, m)); return; }
      const periodNo = Math.max(1, Math.min(12, Number(m.split('-')[1]) || 1));
      const res = await v2AuthFetch(`/api/v2/engines/budget?budget_id=${encodeURIComponent(firstId)}&period_no=${periodNo}`, { headers: hdrs });
      if (!activeRef.current) return;
      if (res.status === 403) { setIsForbidden(true); setData(null); return; }
      if (!res.ok) { const errJson = await res.json().catch(() => ({})); throw new Error(errJson.error?.message || errJson.error || 'Failed to fetch budget'); }
      const json = await res.json();
      if (!activeRef.current) return;
      setIsForbidden(false);
      setData(Array.isArray(json?.lines) ? json : { ...emptySummary(y, m), ...json });
    } catch (err: any) {
      if (activeRef.current) setError(err.message || 'Error');
    } finally { if (activeRef.current) setIsLoading(false); }
  }, [appUser?.company_code, year, month]);

  const fetchPolicy = useCallback(async () => {
    if (!appUser?.company_code) return;
    try {
      const res = await v2AuthFetch('/api/v2/r/budgets', {
        headers: { 'x-company-id': appUser.company_code },
      });
      if (!res.ok || !activeRef.current) return;
      const json = await res.json().catch(() => null);
      if (!json || !activeRef.current) return;
      if (json.policy) {
        setPolicyData(json as BudgetPolicyData);
      } else {
        setPolicyData({
          policy: {
            controlled_accounts: [],
            quick_expense: { single_max: 50000, monthly_max: 300000 },
            is_default: true,
          },
          me: { departments: [], can_choose_any: false, suggested_id: null },
        });
      }
    } catch (err) {
      console.error('fetchPolicy error:', err);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchBudget();
    fetchPolicy();
  }, [fetchBudget, fetchPolicy]);

  const postBudgetOp = async (url: string, body: unknown, okText: string, errText: string, onOk?: () => void) => {
    setIsSubmitting(true);
    try {
      const res = await v2AuthFetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-company-id': appUser?.company_code || '', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(body),
      });
      const resJson = await res.json().catch(() => ({}));
      if (!res.ok || resJson.error) {
        const msg = typeof resJson.error === 'string' ? resJson.error : resJson.error?.message || errText;
        toast.error(msg); return false;
      }
      toast.success(okText);
      onOk?.();
      await fetchBudget();
      return true;
    } catch (err: any) {
      toast.error(err.message || errText); return false;
    } finally { setIsSubmitting(false); }
  };

  const allocateBudget = (payload: any) => postBudgetOp(
    '/api/v2/finance/budget-lines', payload,
    t('예산 할당이 완료되었습니다.'), t('예산 할당 중 오류가 발생했습니다.'),
    () => { setShowAllocateModal(false); setEditingLine(null); }
  );

  const updatePolicy = async (payload: any) => {
    const ok = await postBudgetOp('/api/v2/r/budgets', payload,
      t('예산 설정이 저장되었습니다.'), t('예산 설정 저장 중 오류가 발생했습니다.'),
      () => setShowPolicyModal(false)
    );
    if (ok) await fetchPolicy();
    return ok;
  };

  const assignEntries = (journal_ids: string[], department_id: string | null) => postBudgetOp(
    '/api/v2/r/budget-lines', { action: 'ASSIGN', journal_ids, department_id },
    t('전표가 재배정되었습니다.'), t('전표 재배정 중 오류가 발생했습니다.')
  );

  const markReviewedEntries = (journal_ids: string[]) => postBudgetOp(
    '/api/v2/r/budget-lines', { action: 'MARK_REVIEWED', journal_ids },
    t('사후 검토가 완료되었습니다.'), t('사후 검토 처리 중 오류가 발생했습니다.')
  );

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

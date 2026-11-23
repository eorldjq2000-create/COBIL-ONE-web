import { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export interface OpeningBalanceRow {
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  memo?: string;
}

export interface ExistingOpeningEntry {
  id: string; date: string; total_amount: number; description: string;
  created_at?: string; created_by?: string;
  lines?: Array<{ account_code: string; account_name?: string | null; debit: number; credit: number }>;
}

export const fmt = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

export function getDefaultBaseDate(): string {
  const now = new Date();
  const kst = new Date(now.getTime() + now.getTimezoneOffset() * 60000 + 9 * 3600000);
  const lastDay = new Date(kst.getFullYear(), kst.getMonth(), 0);
  const y = lastDay.getFullYear();
  const m = String(lastDay.getMonth() + 1).padStart(2, '0');
  const d = String(lastDay.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function useOpeningBalance(isOpen: boolean) {
  const { appUser } = useAuth();
  const [baseDate, setBaseDate] = useState<string>(getDefaultBaseDate());
  const [lines, setLines] = useState<OpeningBalanceRow[]>([]);
  const [existingOpening, setExistingOpening] = useState<ExistingOpeningEntry | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [ackBalancing, setAckBalancing] = useState<boolean>(false);
  const idemRef = useRef<{ sig: string; key: string } | null>(null);

  const companyId = appUser?.company_code || '';

  const fetchExisting = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = {};
      if (companyId) headers['x-company-id'] = companyId;
      const res = await v2AuthFetch('/api/v2/finance/opening-balance', { headers });
      const data = await res.json();
      if (!res.ok) {
        const msg = typeof data?.error === 'string' ? data.error : data?.error?.message;
        throw new Error(msg || '기초잔액 조회 실패');
      }
      setExistingOpening(data.exists ? data.entry : null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '기초잔액 조회 실패';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    if (isOpen) void fetchExisting();
  }, [isOpen, fetchExisting]);

  const addLine = useCallback((account_code: string, account_name: string) => {
    setLines((prev) => [...prev, { account_code, account_name, debit: 0, credit: 0, memo: '' }]);
  }, []);

  const removeLine = useCallback((index: number) => {
    setLines((prev) => prev.filter((_, idx) => idx !== index));
  }, []);

  const updateLine = useCallback(
    (index: number, field: 'debit' | 'credit' | 'memo', value: number | string) => {
      setLines((prev) =>
        prev.map((item, idx) => {
          if (idx !== index) return item;
          if (field === 'memo') return { ...item, memo: String(value) };
          const numVal = Math.max(0, Math.trunc(Number(value) || 0));
          if (field === 'debit') return { ...item, debit: numVal, credit: numVal > 0 ? 0 : item.credit };
          return { ...item, credit: numVal, debit: numVal > 0 ? 0 : item.debit };
        })
      );
    },
    []
  );

  const { totalDebit, totalCredit, difference, balancingAmount, balancingSide } = useMemo(() => {
    const d = lines.reduce((acc, l) => acc + (Number(l.debit) || 0), 0);
    const c = lines.reduce((acc, l) => acc + (Number(l.credit) || 0), 0);
    const diff = d - c;
    const side = diff > 0 ? ('credit' as const) : diff < 0 ? ('debit' as const) : null;
    return {
      totalDebit: d,
      totalCredit: c,
      difference: diff,
      balancingAmount: Math.abs(diff),
      balancingSide: side,
    };
  }, [lines]);

  useEffect(() => {
    setAckBalancing(false);
  }, [difference, isOpen]);

  const submitOpeningBalance = useCallback(async () => {
    setSubmitting(true);
    setError(null);
    try {
      const validLines = lines.filter((l) => l.debit > 0 || l.credit > 0);
      if (validLines.length === 0) throw new Error('최소 1개 이상의 유효한 금액이 입력되어야 합니다.');
      if (balancingAmount > 0 && !ackBalancing) {
        throw new Error('차액을 이월이익잉여금(375)으로 대체하는 것에 동의해야 합니다.');
      }

      const cleanLines = validLines.map((l) => ({
        account_code: l.account_code,
        ...(l.account_name ? { account_name: l.account_name } : {}),
        debit: l.debit,
        credit: l.credit,
        ...(l.memo?.trim() ? { memo: l.memo.trim() } : {}),
      }));
      const payload: Record<string, unknown> = {
        base_date: baseDate,
        lines: cleanLines,
        ...(balancingAmount > 0 ? {
          acknowledgeBalancingTo375: true,
          expectedBalancingAmount: balancingAmount,
          expectedBalancingSide: balancingSide,
        } : {}),
      };

      const body = JSON.stringify(payload);
      if (!idemRef.current || idemRef.current.sig !== body) {
        idemRef.current = { sig: body, key: crypto.randomUUID() };
      }
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Idempotency-Key': idemRef.current.key,
      };
      if (companyId) headers['x-company-id'] = companyId;

      const res = await v2AuthFetch('/api/v2/finance/opening-balance', {
        method: 'POST',
        headers,
        body,
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = typeof data?.error === 'string' ? data.error : data?.error?.message;
        throw new Error(msg || '기초잔액 등록에 실패했습니다.');
      }
      idemRef.current = null;

      await fetchExisting();
      return { success: true, data };
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '기초잔액 등록 오류';
      setError(msg);
      return { success: false, error: msg };
    } finally {
      setSubmitting(false);
    }
  }, [baseDate, lines, balancingAmount, ackBalancing, balancingSide, companyId, fetchExisting]);

  return {
    baseDate, setBaseDate, lines, existingOpening, loading, submitting, error,
    totalDebit, totalCredit, difference, balancingAmount, balancingSide,
    ackBalancing, setAckBalancing, addLine, removeLine, updateLine,
    submitOpeningBalance, refetchExisting: fetchExisting,
  };
}

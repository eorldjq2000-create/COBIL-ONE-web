"use client";

import { useState, useCallback } from 'react';
import type { LedgerSide } from '@/services/finance/ledgerQuery';
import type { SuggestionResult, SuggestedPair } from '@/services/finance/ledgerSuggest';
import type { LedgerAgingResult } from '@/services/finance/ledgerAging';

export function useLedgerAllocations() {
  const [suggestions, setSuggestions] = useState<SuggestionResult | null>(null);
  const [agingData, setAgingData] = useState<LedgerAgingResult | null>(null);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [applyingAllocations, setApplyingAllocations] = useState(false);
  const [voidingAllocation, setVoidingAllocation] = useState(false);
  const [loadingAging, setLoadingAging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchSuggestions = useCallback(async (side: LedgerSide, clientId: string) => {
    if (!clientId) return null;
    setLoadingSuggestions(true);
    setError(null);
    try {
      const res = await fetch(`/api/finance/ledger/suggest?side=${side}&client_id=${clientId}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '제안 목록을 불러오지 못했습니다.');
      setSuggestions(data);
      return data as SuggestionResult;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '오류가 발생했습니다.';
      setError(msg);
      return null;
    } finally {
      setLoadingSuggestions(false);
    }
  }, []);

  const applyAllocations = useCallback(async (
    side: LedgerSide,
    pairs: Array<{ debit_ref: string; credit_ref: string; amount: number }>
  ) => {
    setApplyingAllocations(true);
    setError(null);
    try {
      const key = `alloc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await fetch('/api/finance/ledger/allocations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': key,
        },
        body: JSON.stringify({ side, pairs }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '반제 처리에 실패했습니다.');
      return data;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '반제 처리 실패';
      setError(msg);
      throw err;
    } finally {
      setApplyingAllocations(false);
    }
  }, []);

  const voidAllocation = useCallback(async (allocationId: string, reason: string) => {
    setVoidingAllocation(true);
    setError(null);
    try {
      const res = await fetch(`/api/finance/ledger/allocations/${encodeURIComponent(allocationId)}/void`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '반제 해제에 실패했습니다.');
      return data;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '반제 해제 실패';
      setError(msg);
      throw err;
    } finally {
      setVoidingAllocation(false);
    }
  }, []);

  const fetchAging = useCallback(async (side: LedgerSide, clientId?: string | null) => {
    setLoadingAging(true);
    setError(null);
    try {
      const query = clientId ? `&client_id=${clientId}` : '';
      const res = await fetch(`/api/finance/ledger/aging?side=${side}${query}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '연령 분석을 불러오지 못했습니다.');
      setAgingData(data);
      return data as LedgerAgingResult;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '연령 분석 로드 실패';
      setError(msg);
      return null;
    } finally {
      setLoadingAging(false);
    }
  }, []);

  return {
    suggestions,
    agingData,
    loadingSuggestions,
    applyingAllocations,
    voidingAllocation,
    loadingAging,
    error,
    fetchSuggestions,
    applyAllocations,
    voidAllocation,
    fetchAging,
    clearSuggestions: () => setSuggestions(null),
  };
}

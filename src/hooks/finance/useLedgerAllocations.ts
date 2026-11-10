"use client";

import { useState, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import type { LedgerSide } from '@/services/finance/ledgerQuery';
import type { SuggestionResult } from '@/services/finance/ledgerSuggest';
import type { LedgerAgingResult } from '@/services/finance/ledgerAging';

export function useLedgerAllocations() {
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;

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
    pairs: Array<{ debit_ref: string; credit_ref: string; amount: number }>,
    explicitCompanyId?: string
  ) => {
    setApplyingAllocations(true);
    setError(null);
    try {
      const targetCompany = explicitCompanyId || companyCode;
      const key = `alloc-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Idempotency-Key': key,
      };
      if (targetCompany) {
        headers['x-company-id'] = targetCompany;
      }
      const allocations = pairs.map(p => ({
        debit_journal_line_id: (p as any).debit_journal_line_id || p.debit_ref,
        credit_journal_line_id: (p as any).credit_journal_line_id || p.credit_ref,
        amount_krw: String(Math.round(p.amount)),
      }));

      const res = await fetch('/api/v2/engines/openitem/run', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          allocations,
        }),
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
  }, [companyCode]);

  const voidAllocation = useCallback(async (allocationId: string, reason: string) => {
    setVoidingAllocation(true);
    setError(null);
    try {
      // NOTE: v2 openitem allocation void/cancel API endpoint is currently absent on the server.
      // Falls back to existing endpoint until /api/v2/engines/openitem/[id]/cancel is implemented.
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

  const fetchAging = useCallback(async (side: LedgerSide, clientId?: string | null, explicitCompanyId?: string) => {
    setLoadingAging(true);
    setError(null);
    try {
      const targetCompany = explicitCompanyId || companyCode;
      const headers: Record<string, string> = {};
      if (targetCompany) {
        headers['x-company-id'] = targetCompany;
      }
      const query = clientId ? `&party_id=${encodeURIComponent(clientId)}` : '';
      const res = await fetch(`/api/v2/engines/openitem/aging?ledger_side=${side}${query}`, {
        headers,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '연령 분석을 불러오지 못했습니다.');

      let resultData: LedgerAgingResult;
      if (Array.isArray(data.rows)) {
        const bucketTotals = {
          CURRENT: 0,
          '1_30': 0,
          '31_60': 0,
          '61_90': 0,
          OVER_90: 0,
          UNKNOWN: 0,
        };
        let totalDebit = 0;
        const clients = data.rows.map((r: any) => {
          const b0_30 = Number(r.buckets_krw?.['0_30'] || 0);
          const b31_60 = Number(r.buckets_krw?.['31_60'] || 0);
          const b61_90 = Number(r.buckets_krw?.['61_90'] || 0);
          const bOver90 = Number(r.buckets_krw?.['OVER_90'] || 0);
          const bal = Number(r.balance_krw || (b0_30 + b31_60 + b61_90 + bOver90));
          bucketTotals['1_30'] += b0_30;
          bucketTotals['31_60'] += b31_60;
          bucketTotals['61_90'] += b61_90;
          bucketTotals.OVER_90 += bOver90;
          totalDebit += bal;
          return {
            client_id: r.party_id,
            client_name: r.party_name || r.party_id,
            buckets: {
              CURRENT: 0,
              '1_30': b0_30,
              '31_60': b31_60,
              '61_90': b61_90,
              OVER_90: bOver90,
              UNKNOWN: 0,
            },
            total_open_debit: bal,
            unapplied_credit: 0,
            net_balance: bal,
          };
        });
        resultData = {
          side,
          as_of_date: data.as_of || '',
          bucket_totals: bucketTotals,
          total_open_debit: totalDebit,
          total_unapplied_credit: 0,
          net_total_balance: totalDebit,
          clients,
        };
      } else {
        resultData = data as LedgerAgingResult;
      }
      setAgingData(resultData);
      return resultData;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '연령 분석 로드 실패';
      setError(msg);
      return null;
    } finally {
      setLoadingAging(false);
    }
  }, [companyCode]);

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

"use client";

import { useState, useEffect } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useApiClient } from "@/lib/apiClient";

export interface AgingBucket {
  period: string;
  amount: number;
  allowanceRate: number;
}

export interface Receivable {
  id: string;
  client: string;
  amount: number;
  dueDate: string;
}

export function useAgingChart() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const apiFetch = useApiClient();

  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [loading, setLoading] = useState(true);
  const [buckets, setBuckets] = useState<AgingBucket[]>([
    { period: '정상 (기한 내)', amount: 0, allowanceRate: 0.01 },
    { period: '1~30일 연체', amount: 0, allowanceRate: 0.05 },
    { period: '31~60일 연체', amount: 0, allowanceRate: 0.20 },
    { period: '61~90일 연체', amount: 0, allowanceRate: 0.50 },
    { period: '90일 초과 (악성)', amount: 0, allowanceRate: 1.00 },
    { period: '만기 미상', amount: 0, allowanceRate: 0.05 },
  ]);
  const [totalAR, setTotalAR] = useState(0);
  const [totalAllowance, setTotalAllowance] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (!appUser?.company_code) {
      setLoading(false);
      return;
    }

    const loadAging = async () => {
      try {
        const headers: Record<string, string> = {};
        if (appUser.company_code) {
          headers['x-company-id'] = appUser.company_code;
        }
        const response = await apiFetch('/api/v2/engines/openitem/aging?ledger_side=AR', {
          headers,
        });
        if (cancelled) return;
        if (!response.ok) {
          if (!cancelled) { toast.error(t('데이터를 불러오지 못했습니다')); setLoading(false); }
          return;
        }
        const data = await response.json();
        if (cancelled) return;
        if (data.aging?.buckets) {
          setBuckets(data.aging.buckets.map((b: any) => ({ period: b.period, amount: b.amount, allowanceRate: b.allowanceRate })));
        } else if (Array.isArray(data.rows)) {
          let b0_30 = 0;
          let b31_60 = 0;
          let b61_90 = 0;
          let bOver90 = 0;
          let total = 0;
          for (const row of data.rows) {
            const krw0_30 = Number(row.buckets_krw?.['0_30'] || 0);
            const krw31_60 = Number(row.buckets_krw?.['31_60'] || 0);
            const krw61_90 = Number(row.buckets_krw?.['61_90'] || 0);
            const krwOver90 = Number(row.buckets_krw?.['OVER_90'] || 0);
            b0_30 += krw0_30;
            b31_60 += krw31_60;
            b61_90 += krw61_90;
            bOver90 += krwOver90;
            total += Number(row.balance_krw ?? (krw0_30 + krw31_60 + krw61_90 + krwOver90));
          }
          const newBuckets: AgingBucket[] = [
            { period: '정상 (기한 내)', amount: b0_30, allowanceRate: 0.01 },
            { period: '1~30일 연체', amount: b31_60, allowanceRate: 0.05 },
            { period: '31~60일 연체', amount: b61_90, allowanceRate: 0.20 },
            { period: '61~90일 연체', amount: bOver90, allowanceRate: 0.50 },
            { period: '90일 초과 (악성)', amount: 0, allowanceRate: 1.00 },
            { period: '만기 미상', amount: 0, allowanceRate: 0.05 },
          ];
          setBuckets(newBuckets);
          setTotalAR(total);
          const allowance = Math.round(
            b0_30 * 0.01 + b31_60 * 0.05 + b61_90 * 0.20 + bOver90 * 0.50
          );
          setTotalAllowance(allowance);
        }
        if (typeof data.aging?.totalAr === 'number') setTotalAR(data.aging.totalAr);
        if (typeof data.badDebtCalculation?.targetAllowance === 'number') setTotalAllowance(data.badDebtCalculation.targetAllowance);
        if (Array.isArray(data.badDebtCalculation?.orders)) {
          setReceivables(
            data.badDebtCalculation.orders.map((ord: any) => ({
              id: ord.orderId,
              client: ord.clientName,
              amount: ord.remainingBalance,
              dueDate: ord.dueDate || '만기 미상',
            }))
          );
        } else if (Array.isArray(data.rows)) {
          setReceivables(
            data.rows.map((row: any) => ({
              id: row.party_id,
              client: row.party_name || row.party_id,
              amount: Number(row.balance_krw || 0),
              dueDate: row.due_date || '만기 미상',
            }))
          );
        }
        if (!cancelled) setLoading(false);
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to load aging data:', err);
          toast.error(t('데이터를 불러오지 못했습니다'));
          setLoading(false);
        }
      }
    };

    loadAging();
    return () => { cancelled = true; };
  }, [appUser?.company_code, apiFetch, t]);

  const handleCreateJournal = async () => {
    if (!appUser?.company_code) return;
    try {
      const idempotencyKey = crypto.randomUUID();
      const response = await apiFetch('/api/finance/aging/journal', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ reason: '연령분석 기반 대손충당금 설정' })
      });

      const resData = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(resData.error || '전표 발행 실패');
      }

      const committedAmount = resData.amount ?? totalAllowance;
      toast.success(`${t('대손충당금 결산 전표 발행')}: ${formatCurrency(committedAmount)}`);
    } catch (err: any) {
      console.error("Failed to commit journal entry:", err);
      toast.error(err?.message || t('전표 발행 중 오류가 발생했습니다.'));
    }
  };

  return {
    receivables,
    loading,
    buckets,
    totalAR,
    totalAllowance,
    handleCreateJournal,
  };
}

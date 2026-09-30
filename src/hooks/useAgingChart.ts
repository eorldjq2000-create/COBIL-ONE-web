"use client";

import { useState, useEffect } from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "react-hot-toast";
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
        const response = await apiFetch('/api/finance/aging');
        if (cancelled) return;
        if (!response.ok) {
          if (!cancelled) { toast.error(t('데이터를 불러오지 못했습니다')); setLoading(false); }
          return;
        }
        const data = await response.json();
        if (cancelled) return;
        if (data.aging?.buckets) {
          setBuckets(data.aging.buckets.map((b: any) => ({ period: b.period, amount: b.amount, allowanceRate: b.allowanceRate })));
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
  }, [appUser?.company_code, apiFetch]);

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
      toast.success(t(`[결산 전표 발행 완료] 대손충당금 ${formatCurrency(committedAmount)} 분개가 기안되었습니다.`));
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

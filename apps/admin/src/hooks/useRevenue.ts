"use client";

import { useState, useEffect, useCallback } from 'react';
import { auth } from '@/lib/firebase';
import { toast } from 'sonner';
import { exportToCsv } from '@/lib/exportCsv';
import {
  RevenueKpiSummary,
  MonthlyRevenueSnapshot,
  ModuleRevenueDetail,
} from '@/lib/revenue/types';
import { MODULE_NAMES_KO } from '@/lib/revenue/constants';

export function useRevenue() {
  const [kpi, setKpi] = useState<RevenueKpiSummary | null>(null);
  const [history, setHistory] = useState<MonthlyRevenueSnapshot[]>([]);
  const [moduleBreakdown, setModuleBreakdown] = useState<Record<string, ModuleRevenueDetail>>({});
  const [currentMonth, setCurrentMonth] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isRecalculating, setIsRecalculating] = useState<boolean>(false);

  const fetchRevenueData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/admin/revenue', {
        headers: {
          Authorization: `Bearer ${token || ''}`,
        },
      });

      if (!res.ok) {
        throw new Error('매출 데이터를 불러오는데 실패했습니다.');
      }

      const data = await res.json();
      if (data.success) {
        setKpi(data.kpi);
        setHistory(data.history || []);
        setModuleBreakdown(data.module_breakdown || {});
        setCurrentMonth(data.current_month || '');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '매출 데이터 조회 실패';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRevenueData();
  }, [fetchRevenueData]);

  const recalculate = async (reason: string, month?: string): Promise<boolean> => {
    if (!reason || reason.trim().length < 5) {
      toast.error('재계산 사유를 5자 이상 입력해주세요.');
      return false;
    }

    setIsRecalculating(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/admin/revenue/recalculate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token || ''}`,
        },
        body: JSON.stringify({ reason: reason.trim(), month }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '재계산 요청이 실패했습니다.');
      }

      toast.success('매출 지표가 성공적으로 재계산되었습니다.');
      await fetchRevenueData();
      return true;
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '재계산 중 오류가 발생했습니다.';
      toast.error(msg);
      return false;
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleExportCsv = () => {
    if (!history || history.length === 0) {
      toast.info('추출할 히스토리 데이터가 없습니다.');
      return;
    }

    const headers = [
      '기준년월',
      'MRR(원)',
      'ARR(원)',
      '당월결제액(원)',
      '환불액(원)',
      '순매출(원)',
      '신규MRR(원)',
      '확장MRR(원)',
      '축소MRR(원)',
      '이탈MRR(원)',
      '순증감MRR(원)',
      '활성고객사수',
      '이탈률(%)',
      '체험전환율(%)',
      '확정여부',
    ];

    const rows = history.map((s) => ({
      기준년월: s.month,
      'MRR(원)': s.mrr,
      'ARR(원)': s.arr,
      '당월결제액(원)': s.gross_revenue,
      '환불액(원)': s.refund_amount,
      '순매출(원)': s.net_revenue,
      '신규MRR(원)': s.new_mrr,
      '확장MRR(원)': s.expansion_mrr,
      '축소MRR(원)': s.contraction_mrr,
      '이탈MRR(원)': s.churned_mrr,
      '순증감MRR(원)': s.net_new_mrr,
      활성고객사수: s.active_companies_count,
      '이탈률(%)': s.churn_rate,
      '체험전환율(%)': s.trial_conversion_rate,
      확정여부: s.is_finalized ? '확정' : '집계중',
    }));

    exportToCsv(`revenue_history_${new Date().toISOString().slice(0, 10)}.csv`, rows, headers);
  };

  return {
    kpi,
    history,
    moduleBreakdown,
    currentMonth,
    loading,
    error,
    isRecalculating,
    refetch: fetchRevenueData,
    recalculate,
    exportCsv: handleExportCsv,
    moduleNamesKo: MODULE_NAMES_KO,
  };
}

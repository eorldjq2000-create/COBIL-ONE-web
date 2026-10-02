import { useState, useCallback } from 'react';

export interface ValuationItem {
  id: string;
  name: string;
  quantity: number;
  moving_average_cost: number;
  valuation_amount: number;
}

export interface ValuationData {
  totalValuation: number;
  items: ValuationItem[];
}

export function useMovingAverageValuation() {
  const [data, setData] = useState<ValuationData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [hasFetched, setHasFetched] = useState<boolean>(false);

  const fetchValuation = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/inventory/valuation/moving-average', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'GET_VALUATION' }),
      });
      const resJson = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(resJson.error || `HTTP ${res.status}`);
      }
      setData({
        totalValuation: resJson.totalValuation ?? 0,
        items: Array.isArray(resJson.items) ? resJson.items : [],
      });
      setHasFetched(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '이동평균 재고 평가 조회 실패';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  return {
    data,
    loading,
    error,
    hasFetched,
    fetchValuation,
  };
}

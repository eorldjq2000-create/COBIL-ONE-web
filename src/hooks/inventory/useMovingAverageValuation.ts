import { useCallback, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';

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
  const { t } = useLanguage();
  const [hasFetched, setHasFetched] = useState(false);
  const fetchValuation = useCallback(async () => { setHasFetched(true); }, []);
  // 이동별 원가 층을 현재 재고 평가액으로 합산할 수 없다. 기존 호출부의 모양을 유지한다.
  return {
    data: null as ValuationData | null,
    loading: false,
    error: t('준비 중: 현재 재고의 이동평균 평가 조회 API가 필요합니다.'),
    hasFetched,
    fetchValuation,
  };
}

import { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { useApiClient } from '@/lib/apiClient';
import { DEMO_MARGIN_DATA, DEMO_DAILY_TREND } from '@/lib/demoData';
import { calculateFinancialPrediction, FinancialPredictionResult } from '@/lib/ai/financialPredictor';

export interface DailyTrendItem {
  day: string;
  revenue: number;
  expense: number;
}

export function mapOverviewToDailyTrend(
  daily: Array<{ date: string; sales: number | string; expenses?: number | string }>,
  currentDay: number,
  t: (k: string) => string = (k) => k
): DailyTrendItem[] {
  let cumRev = 0;
  let cumExp = 0;
  return (daily || []).map((item) => {
    cumRev += Number(item.sales || 0);
    cumExp += Number(item.expenses || 0);
    const dayNum = parseInt(item.date.slice(8, 10), 10);
    const dayLabel = dayNum === currentDay ? t('오늘') : `${dayNum}${t('일')}`;
    return { day: dayLabel, revenue: cumRev, expense: cumExp };
  });
}

export function useAnalyticsData() {
  const { t } = useLanguage();
  const { appUser, isLoading: isAuthLoading } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const apiFetch = useApiClient();

  const [mounted, setMounted] = useState(false);
  const [company_code, setCompanyCode] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<FinancialPredictionResult | null>(null);
  const [dailyTrend, setDailyTrend] = useState<DailyTrendItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [isForbidden, setIsForbidden] = useState(false);
  const [expensesHidden, setExpensesHidden] = useState(false);

  // 1. 마운트 상태 동기화
  useEffect(() => {
    setMounted(true);
  }, []);

  // 2. 인증 완료 시 사용자 속해있는 회사 코드 분리 바인딩
  useEffect(() => {
    if (!isAuthLoading) {
      if (appUser?.company_code) {
        setCompanyCode(appUser.company_code);
      } else {
        setCompanyCode(null);
        setLoading(false);
      }
    }
  }, [isAuthLoading, appUser?.company_code]);

  // 3. 회사 코드가 정상 로드된 후 서버 집계 API 호출
  useEffect(() => {
    if (!company_code) return;

    let isMounted = true;

    const fetchAnalytics = async () => {
      try {
        if (isMounted) setLoading(true);

        if (isDemoMode) {
          const thisMonth = DEMO_MARGIN_DATA[DEMO_MARGIN_DATA.length - 1];
          const totalRevenue = thisMonth.revenue;
          const totalExpense = thisMonth.cogs;
          const predictedProfit = totalRevenue - totalExpense;
          const burnRatePercentage = Math.min(100, Math.round((totalExpense / 50000000) * 100));
          if (isMounted) {
            setDailyTrend(DEMO_DAILY_TREND);
            setPrediction({
              totalRevenue,
              totalExpense,
              predictedProfit,
              burnRatePercentage,
              bepStatus: 'SAFETY',
              recommendation: t('현재 예산 소진율 및 손익 구조가 안정적인 상태입니다.'),
            });
          }
          return;
        }

        const res = await apiFetch('/api/v2/analytics/overview', {
          headers: {
            'x-company-id': company_code,
          },
        });
        if (res.status === 403) {
          if (isMounted) {
            setIsForbidden(true);
            setLoading(false);
          }
          return;
        }
        if (!res.ok) throw new Error('Failed to fetch analytics overview');
        const data = await res.json();

        if (isMounted) {
          const isExpHidden = Boolean(data.expenses_hidden ?? data.expensesHidden);
          setExpensesHidden(isExpHidden);
          const currentDay = Number(data.current_day ?? data.currentDay ?? 1);
          const daysInMonth = Number(data.days_in_month ?? data.daysInMonth ?? 30);
          const trend = mapOverviewToDailyTrend(data.daily || [], currentDay, t);
          setDailyTrend(trend);

          const salesTotal = Number(data.sales?.total || 0);
          const expTotal = isExpHidden ? 0 : Number(data.expenses?.total || 0);

          const result = calculateFinancialPrediction(
            salesTotal,
            expTotal,
            50000000,
            { daysInMonth, currentDay }
          );
          setPrediction(result);
        }
      } catch (err) {
        console.error('[ANALYTICS_FETCH_ERROR] AI 경영 분석 데이터 로드 실패:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchAnalytics();

    return () => {
      isMounted = false;
    };
  }, [company_code, isDemoMode, apiFetch]);

  return {
    mounted,
    isAuthLoading,
    appUser,
    prediction,
    dailyTrend,
    loading,
    isForbidden,
    expensesHidden,
  };
}

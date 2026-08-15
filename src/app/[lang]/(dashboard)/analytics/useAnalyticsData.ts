import { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { DEMO_MARGIN_DATA, DEMO_DAILY_TREND } from '@/lib/demoData';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { calculateFinancialPrediction, FinancialPredictionResult } from '@/lib/ai/financialPredictor';

export interface DailyTrendItem {
  day: string;
  revenue: number;
  expense: number;
}

export function useAnalyticsData() {
  const { t } = useLanguage();
  const { appUser, isLoading: isAuthLoading } = useAuth();
  const { isDemoMode } = useFeatureFlags();

  const [mounted, setMounted] = useState(false);
  const [company_code, setCompanyCode] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<FinancialPredictionResult | null>(null);
  const [dailyTrend, setDailyTrend] = useState<DailyTrendItem[]>([]);
  const [loading, setLoading] = useState(true);

  // 1. 마운트 상태 동기화
  useEffect(() => {
    setMounted(true);
  }, []);

  // 2. 인증 완료 시 사용자 속해있는 회사 코드 분리 바인딩 (하드코딩 방지)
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

  // 3. 회사 코드가 정상 로드된 후 데이터 쿼리 수행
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

        const salesSnap = await getDocs(query(collection(db, "SalesOrders"), where("company_code", "==", company_code))).catch(() => ({ docs: [] }));
        const salesData = salesSnap.docs.map(d => d.data() as any);

        const expSnap = await getDocs(query(collection(db, "Expenses"), where("company_code", "==", company_code))).catch(() => ({ docs: [] }));
        const expData = expSnap.docs.map(d => d.data() as any);

        // 이번 달 일자별 누적(Running Total) 매출/지출 집계
        const now = new Date();
        const todayDate = now.getDate();
        const dailyMap: Record<number, { revenue: number; expense: number }> = {};
        for (let d = 1; d <= todayDate; d++) dailyMap[d] = { revenue: 0, expense: 0 };

        const toDate = (v: any) => (v?.toDate ? v.toDate() : new Date(v));
        salesData.forEach((s: any) => {
          const dt = toDate(s.created_at);
          if (dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear() && dailyMap[dt.getDate()]) {
            dailyMap[dt.getDate()].revenue += Number(s.total_amount || 0);
          }
        });
        expData.forEach((e: any) => {
          const dt = toDate(e.created_at);
          if (dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear() && dailyMap[dt.getDate()]) {
            dailyMap[dt.getDate()].expense += Number(e.amount || 0);
          }
        });

        let cumRev = 0, cumExp = 0;
        const trend = Array.from({ length: todayDate }, (_, i) => i + 1).map(d => {
          cumRev += dailyMap[d].revenue;
          cumExp += dailyMap[d].expense;
          return { day: d === todayDate ? t('오늘') : `${d}${t('일')}`, revenue: cumRev, expense: cumExp };
        });
        if (isMounted) setDailyTrend(trend);

        const result = calculateFinancialPrediction(salesData, expData);
        if (isMounted) setPrediction(result);
      } catch (err) {
        console.error("[ANALYTICS_FETCH_ERROR] AI 경영 분석 데이터 로드 실패:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchAnalytics();

    return () => {
      isMounted = false;
    };
  }, [company_code, isDemoMode, t]);

  return {
    mounted,
    isAuthLoading,
    appUser,
    prediction,
    dailyTrend,
    loading,
  };
}

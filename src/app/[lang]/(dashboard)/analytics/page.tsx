"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { DEMO_MARGIN_DATA, DEMO_DAILY_TREND } from '@/lib/demoData';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { calculateFinancialPrediction, FinancialPredictionResult } from '@/lib/ai/financialPredictor';
import { BrainCircuit, CheckCircle, ShieldAlert, AlertCircle, Loader2 } from 'lucide-react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

export default function AnalyticsPage() {
  const { t } = useLanguage();
  const { appUser, isLoading: isAuthLoading } = useAuth();
  const { isDemoMode } = useFeatureFlags();

  const [mounted, setMounted] = useState(false);
  const [company_code, setCompanyCode] = useState<string | null>(null);
  const [prediction, setPrediction] = useState<FinancialPredictionResult | null>(null);
  const [dailyTrend, setDailyTrend] = useState<{ day: string; revenue: number; expense: number }[]>([]);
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
        // 소속 회사 코드가 없는 예외 사용자를 위한 명시적 처리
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

  // 4. 인증 진행 중이거나 마운트 이전일 때 스켈레톤 로더 출력 (권장 아키텍처 반영)
  if (!mounted || isAuthLoading) {
    return (
      <div className="p-8 space-y-6 max-w-6xl mx-auto animate-pulse">
        <div className="h-10 bg-neutral-800/50 rounded-xl w-1/3"></div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="h-28 bg-neutral-800/40 rounded-2xl"></div>
          <div className="h-28 bg-neutral-800/40 rounded-2xl"></div>
          <div className="h-28 bg-neutral-800/40 rounded-2xl"></div>
        </div>
        <div className="h-64 bg-neutral-800/40 rounded-2xl"></div>
      </div>
    );
  }

  // 5. 소속 회사 코드가 없는 계정 경고
  if (!isAuthLoading && !appUser?.company_code) {
    return (
      <div className="p-12 text-center bg-neutral-900/60 border border-white/10 rounded-2xl space-y-3 max-w-2xl mx-auto my-12">
        <AlertCircle className="w-10 h-10 text-amber-400 mx-auto opacity-80" />
        <h3 className="text-base font-bold text-neutral-200">{t('소속 기업 정보를 찾을 수 없습니다.')}</h3>
        <p className="text-xs text-neutral-400 leading-relaxed">
          {t('계정에 등록된 소속 기업 코드(company_code)가 없습니다. 관리자에게 문의하여 지점/기업을 배정받으세요.')}
        </p>
      </div>
    );
  }

  const isEmpty = !prediction || (prediction.totalRevenue === 0 && prediction.totalExpense === 0);

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-center border-b pb-4 dark:border-neutral-800">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2 dark:text-white">
            <BrainCircuit className="w-6 h-6 text-indigo-500" />
            {t('AI 경영 예측 & 원가 분석 대시보드')}
          </h1>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            {t('손익분기점(BEP) 추계 및 월말 예상 매출-지출 예측 보고서')}
          </p>
        </div>
      </div>

      {loading ? (
        <div className="p-12 text-center text-neutral-400 font-bold flex items-center justify-center gap-2">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
          <span>{t('AI 대시보드 분석 데이터를 집계 중입니다...')}</span>
        </div>
      ) : isEmpty ? (
        <div className="p-12 text-center bg-neutral-900/50 border border-white/10 rounded-2xl space-y-3">
          <AlertCircle className="w-10 h-10 text-amber-400 mx-auto opacity-80" />
          <p className="text-base font-bold text-neutral-200">{t('당월 집계된 매출 및 경비 데이터가 없습니다.')}</p>
          <p className="text-xs text-neutral-400 leading-relaxed max-w-md mx-auto">
            {t('수주서 체결 내역이나 지출 전표가 입력되면, AI 손익분기점(BEP) 및 예상 순이익 그래프가 실시간 시각화됩니다.')}
          </p>
        </div>
      ) : prediction ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-2">
            <span className="text-xs font-bold text-neutral-500">{t('당월 누적 매출')}</span>
            <p className="text-2xl font-black text-blue-600 dark:text-blue-400">₩{prediction.totalRevenue.toLocaleString()}</p>
          </div>

          <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-2">
            <span className="text-xs font-bold text-neutral-500">{t('당월 누적 지출')}</span>
            <p className="text-2xl font-black text-red-600 dark:text-red-400">₩{prediction.totalExpense.toLocaleString()}</p>
          </div>

          <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-2">
            <span className="text-xs font-bold text-neutral-500">{t('월말 예상 순이익')}</span>
            <p className={`text-2xl font-black ${prediction.predictedProfit >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
              ₩{prediction.predictedProfit.toLocaleString()}
            </p>
          </div>

          {/* Recharts AreaChart 시각화 그래프 */}
          <div className="md:col-span-3 p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={dailyTrend}>
                <defs>
                  <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.45} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="expGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                <XAxis dataKey="day" stroke="#888888" fontSize={11} />
                <YAxis stroke="#888888" fontSize={12} tickFormatter={(v) => `₩${(v / 1000000).toFixed(0)}M`} />
                <Tooltip
                  formatter={(value: number, name: string) => [`₩${Number(value).toLocaleString()}`, name === 'revenue' ? t('누적 매출') : t('누적 지출')]}
                />
                <Area type="monotone" dataKey="revenue" name="revenue" stroke="#6366f1" strokeWidth={2} fill="url(#revGrad)" />
                <Area type="monotone" dataKey="expense" name="expense" stroke="#f43f5e" strokeWidth={2} fill="url(#expGrad)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* BEP 및 AI 권고 카드 */}
          <div className="md:col-span-3 p-6 bg-gradient-to-r from-indigo-900/40 via-purple-900/40 to-neutral-900 border border-indigo-500/30 rounded-3xl text-white shadow-xl space-y-4">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2 font-bold text-sm text-indigo-300">
                {prediction.bepStatus === 'CRITICAL' ? <ShieldAlert className="w-5 h-5 text-red-400" /> : <CheckCircle className="w-5 h-5 text-emerald-400" />}
                {t('AI 경영 진단 브리핑')}
              </div>
              <span className="px-3 py-1 bg-white/10 rounded-full text-xs font-bold">
                {t('예산 소진율')}: {prediction.burnRatePercentage}%
              </span>
            </div>
            <p className="text-base font-bold leading-relaxed">{prediction.recommendation}</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

"use client";

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { calculateFinancialPrediction, FinancialPredictionResult } from '@/lib/ai/financialPredictor';
import { BrainCircuit, CheckCircle, ShieldAlert, AlertCircle } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';

export default function AnalyticsPage() {
  const { t } = useLanguage();
  const { appUser, isLoading: isAuthLoading } = useAuth();
  const [mounted, setMounted] = useState(false);
  const [prediction, setPrediction] = useState<FinancialPredictionResult | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let isMounted = true;

    const fetchAnalytics = async () => {
      // appUser가 비어있어도 COBIL_MAIN 기본값 적용
      const companyCode = appUser?.company_code || "COBIL_MAIN";
      try {
        if (isMounted) setLoading(true);

        // Firestore 쿼리를 안전하게 수행
        const salesSnap = await getDocs(query(collection(db, "SalesOrders"), where("company_code", "==", companyCode))).catch(() => ({ docs: [] }));
        const salesData = salesSnap.docs.map(d => d.data() as any);

        const expSnap = await getDocs(query(collection(db, "Expenses"), where("company_code", "==", companyCode))).catch(() => ({ docs: [] }));
        const expData = expSnap.docs.map(d => d.data() as any);

        const result = calculateFinancialPrediction(salesData, expData);
        if (isMounted) setPrediction(result);
      } catch (err) {
        console.error("AI 경영 분석 데이터 로드 실패:", err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchAnalytics();

    return () => {
      isMounted = false;
    };
  }, [appUser?.company_code]);

  // Auth 로딩 완료 전이라도 마운트되면 로딩 상태 해제
  if (!mounted) {
    return <div className="p-12 text-center text-neutral-400 font-bold">{t('AI 대시보드 분석 데이터를 집계 중입니다...')}</div>;
  }

  const chartData = prediction ? [
    { name: t('당월 매출'), amount: prediction.totalRevenue },
    { name: t('당월 지출'), amount: prediction.totalExpense },
    { name: t('예상 순이익'), amount: Math.max(0, prediction.predictedProfit) },
  ] : [];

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
        <div className="p-12 text-center text-neutral-400 font-bold">{t('AI 대시보드 분석 데이터를 집계 중입니다...')}</div>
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

          {/* Recharts 시각화 그래프 */}
          <div className="md:col-span-3 p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.1} />
                <XAxis dataKey="name" stroke="#888888" fontSize={12} />
                <YAxis stroke="#888888" fontSize={12} />
                <Tooltip />
                <Bar dataKey="amount" fill="#6366f1" radius={[8, 8, 0, 0]} />
              </BarChart>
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

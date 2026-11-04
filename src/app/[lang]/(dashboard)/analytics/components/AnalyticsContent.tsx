"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { BrainCircuit, CheckCircle, ShieldAlert, AlertCircle, Loader2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import { useAnalyticsData } from '../useAnalyticsData';

const DynamicAnalyticsAreaChart = dynamic(() => import('../AnalyticsAreaChart'), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse bg-neutral-100 dark:bg-neutral-800/40 rounded-xl" />
});

export default function AnalyticsContent() {
  const { t } = useLanguage();
  const { mounted, isAuthLoading, appUser, prediction, dailyTrend, loading, isForbidden, expensesHidden } = useAnalyticsData();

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

  if (isForbidden) {
    return (
      <div className="p-12 text-center bg-neutral-900/60 border border-white/10 rounded-2xl space-y-3 max-w-2xl mx-auto my-12">
        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto opacity-80" />
        <h3 className="text-base font-bold text-neutral-200">{t('영업 분석 조회 권한이 없습니다.')}</h3>
        <p className="text-xs text-neutral-400 leading-relaxed">
          {t('AI 경영 예측 및 원가 분석 대시보드는 영업 조회 권한(canViewSales)이 필요합니다.')}
        </p>
      </div>
    );
  }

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
            <p className="text-2xl font-black text-blue-600 dark:text-blue-400">
              {prediction.totalRevenue.toLocaleString()} {t('원')}
            </p>
          </div>

          <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-2">
            <span className="text-xs font-bold text-neutral-500">{t('당월 누적 지출')}</span>
            <p className="text-2xl font-black text-red-600 dark:text-red-400">
              {expensesHidden ? '-' : `${prediction.totalExpense.toLocaleString()} ${t('원')}`}
            </p>
          </div>

          <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-2">
            <span className="text-xs font-bold text-neutral-500">{t('월말 예상 순이익')}</span>
            <p className={`text-2xl font-black ${prediction.predictedProfit >= 0 ? 'text-emerald-600' : 'text-red-500'}`}>
              {expensesHidden ? '-' : `${prediction.predictedProfit.toLocaleString()} ${t('원')}`}
            </p>
          </div>

          <div className="md:col-span-3 p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl h-64">
            <DynamicAnalyticsAreaChart dailyTrend={dailyTrend} />
          </div>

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

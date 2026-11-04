"use client";

import React, { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useLanguage } from '@/contexts/LanguageContext';
import { ItemForecastResult } from '@/lib/forecast/types';

interface ForecastEvidenceChartProps {
  item: ItemForecastResult | null;
}

export default function ForecastEvidenceChart({ item }: ForecastEvidenceChartProps) {
  const { t } = useLanguage();

  const chartData = useMemo(() => {
    if (!item) return [];

    const data: Array<{ month: string; actual?: number; forecast?: number }> = [];
    const recentHistory = item.history.slice(-12);

    for (const h of recentHistory) {
      data.push({
        month: h.month,
        actual: h.qty,
      });
    }

    if (item.forecast.length > 0 && recentHistory.length > 0) {
      const lastHist = recentHistory[recentHistory.length - 1];
      const matchIdx = data.findIndex((d) => d.month === lastHist.month);
      if (matchIdx !== -1) {
        data[matchIdx].forecast = lastHist.qty;
      }
    }

    for (const f of item.forecast) {
      data.push({
        month: f.month,
        forecast: f.qty,
      });
    }

    return data;
  }, [item]);

  if (!item) {
    return (
      <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-300 p-6 text-slate-400 dark:border-neutral-700">
        <p className="text-xs">{t('품목을 선택하면 과거 실적과 예측 근거 차트가 표시됩니다.')}</p>
      </div>
    );
  }

  const numFmt = new Intl.NumberFormat('ko-KR');

  const formatTooltip = function (value: any, name: any) {
    const label = name === 'actual' ? t('수주 실적') : t('예측 수요');
    return [`${numFmt.format(Number(value) || 0)}개`, label];
  };

  const formatLegend = function (value: any) {
    return value === 'actual' ? t('수주 실적') : t('예측 수요');
  };

  return (
    <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 dark:border-neutral-800">
        <div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            {item.itemName} ({item.itemId})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('과거 12개월 실적 대비 향후 3개월 수요 예측 추세')}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            {item.methodName}
          </span>
          {item.mape !== null && (
            <span className="rounded-md bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              MAPE: {item.mape}%
            </span>
          )}
        </div>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 10, right: 20, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="month" tick={{ fontSize: 11 }} />
            <YAxis tick={{ fontSize: 11 }} />
            <Tooltip formatter={formatTooltip} />
            <Legend formatter={formatLegend} />
            <Line
              type="monotone"
              dataKey="actual"
              stroke="#3b82f6"
              strokeWidth={2}
              dot={{ r: 3 }}
              activeDot={{ r: 5 }}
            />
            <Line
              type="monotone"
              dataKey="forecast"
              stroke="#10b981"
              strokeWidth={2}
              strokeDasharray="4 4"
              dot={{ r: 4 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600 dark:bg-neutral-800/60 dark:text-slate-300">
        <span className="font-semibold text-slate-700 dark:text-slate-200">
          {t('예측 알고리즘 근거')}:
        </span>{' '}
        {item.status === 'INSUFFICIENT_DATA'
          ? t('수주 이력이 3개월 미만이어서 통계적 신뢰도가 부족합니다.')
          : t('최근 6개월 롤링 백테스트를 통해 오차율(MAPE)이 가장 낮은 최적 모델을 자동 선정했습니다.')}
      </div>
    </div>
  );
}

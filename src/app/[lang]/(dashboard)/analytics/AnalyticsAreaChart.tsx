"use client";

import React from 'react';
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useLanguage } from '@/contexts/LanguageContext';

interface AnalyticsAreaChartProps {
  dailyTrend: { day: string; revenue: number; expense: number }[];
}

export default function AnalyticsAreaChart({ dailyTrend }: AnalyticsAreaChartProps) {
  const { t } = useLanguage();

  return (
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
        <YAxis stroke="#888888" fontSize={12} tickFormatter={(v) => `${(v / 1000000).toFixed(0)}M ${t('원')}`} />
        <Tooltip
          formatter={(value: any, name: any) => [`${Number(value || 0).toLocaleString()} ${t('원')}`, name === 'revenue' ? t('누적 매출') : t('누적 지출')]}
        />
        <Area type="monotone" dataKey="revenue" name="revenue" stroke="#6366f1" strokeWidth={2} fill="url(#revGrad)" />
        <Area type="monotone" dataKey="expense" name="expense" stroke="#f43f5e" strokeWidth={2} fill="url(#expGrad)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

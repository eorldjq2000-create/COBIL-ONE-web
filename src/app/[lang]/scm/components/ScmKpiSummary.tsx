'use client';

import React from 'react';
import { Truck, CheckSquare, RotateCcw, AlertTriangle } from 'lucide-react';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';

interface ScmKpiData {
  shipmentsCount: number;
  inboundPendingCount: number | null;
  returnsCount: number;
  qualityClaimsCount: number;
}

interface ScmKpiSummaryProps {
  kpiData: ScmKpiData;
  loading: boolean;
  t: (key: string) => string;
}

export function ScmKpiSummary({ kpiData, loading, t }: ScmKpiSummaryProps) {
  const router = useLocalizedRouter();

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      <div 
        onClick={() => router.push('/orders/shipments')}
        className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-green-400 rounded-2xl p-5 shadow-sm hover:shadow-md cursor-pointer transition-all"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-gray-500">{t('출하 & 배송 진행')}</span>
          <div className="p-2 bg-green-50 dark:bg-green-900/30 text-green-600 rounded-lg">
            <Truck className="w-4 h-4" />
          </div>
        </div>
        <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-3">
          {loading ? '-' : `${kpiData.shipmentsCount}건`}
        </p>
        <span className="text-[11px] text-gray-400 mt-1 block">{t('실시간 피킹 동선 추적')}</span>
      </div>

      <div 
        onClick={() => router.push('/orders/inbound')}
        className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-indigo-400 rounded-2xl p-5 shadow-sm hover:shadow-md cursor-pointer transition-all"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-gray-500">{t('입고 검수 대기')}</span>
          <div className="p-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded-lg">
            <CheckSquare className="w-4 h-4" />
          </div>
        </div>
        <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-3">
          {loading ? '-' : kpiData.inboundPendingCount === null ? t('준비 중') : `${kpiData.inboundPendingCount}건`}
        </p>
        <span className="text-[11px] text-indigo-500 mt-1 block">{t('모바일 검수 대기 중')}</span>
      </div>

      <div 
        onClick={() => router.push('/orders/returns')}
        className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-amber-400 rounded-2xl p-5 shadow-sm hover:shadow-md cursor-pointer transition-all"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-gray-500">{t('반품 / 회수 처리')}</span>
          <div className="p-2 bg-amber-50 dark:bg-amber-900/30 text-amber-600 rounded-lg">
            <RotateCcw className="w-4 h-4" />
          </div>
        </div>
        <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-3">
          {loading ? '-' : `${kpiData.returnsCount}건`}
        </p>
        <span className="text-[11px] text-amber-500 mt-1 block">{t('회수 심사 대기 중')}</span>
      </div>

      <div 
        onClick={() => router.push('/orders/quality-claims')}
        className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-red-400 rounded-2xl p-5 shadow-sm hover:shadow-md cursor-pointer transition-all"
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-gray-500">{t('품질 하자 클레임')}</span>
          <div className="p-2 bg-red-50 dark:bg-red-900/30 text-red-600 rounded-lg">
            <AlertTriangle className="w-4 h-4" />
          </div>
        </div>
        <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-3">
          {loading ? '-' : `${kpiData.qualityClaimsCount}건`}
        </p>
        <span className="text-[11px] text-red-500 mt-1 block">{t('결함 원자재 심사 중')}</span>
      </div>
    </div>
  );
}

"use client";

import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PieChart, AlertCircle, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAgingChart } from '@/hooks/useAgingChart';
import { LedgerTab } from '@/components/finance/ledger/LedgerTab';

export default function AgingChartContent() {
  const { t, formatCurrency } = useLanguage();
  const [activeTab, setActiveTab] = useState<'aging' | 'ledger'>('aging');
  const {
    receivables,
    loading,
    buckets,
    totalAR,
    totalAllowance,
    handleCreateJournal,
  } = useAgingChart();

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            <PieChart className="h-6 w-6 text-blue-500" />{t('미수금 연령 분석 (Aging Chart)')}
          </h1>
          <p className="text-sm text-gray-500 mt-1">{t('매출 채권 연체 기간 분류 및 연령분석법 기반 대손충당금 자동 산출')}</p>
        </div>
        {activeTab === 'aging' && (
          <button
            onClick={handleCreateJournal}
            className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl font-bold text-xs shadow-sm transition"
          >
            {t('대손충당금 결산 전표 발행')}
          </button>
        )}
      </div>

      <div className="flex border-b border-neutral-200 dark:border-neutral-800 gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('aging')}
          className={`pb-3 text-sm font-extrabold transition border-b-2 ${
            activeTab === 'aging'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
        >
          {t('미수금 연령분석')}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('ledger')}
          className={`pb-3 text-sm font-extrabold transition border-b-2 ${
            activeTab === 'ledger'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400'
              : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
          }`}
        >
          {t('거래처 원장')}
        </button>
      </div>

      {activeTab === 'ledger' ? (
        <LedgerTab />
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-gray-500">{t('총 미수금 잔액')}</CardTitle></CardHeader>
              <CardContent><div className="text-3xl font-bold text-gray-900 dark:text-white font-mono">{formatCurrency(totalAR)}</div></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-red-500 flex items-center gap-1">
                  <AlertCircle className="h-4 w-4" />{t('추정 대손충당금 설정액')}
                </CardTitle>
              </CardHeader>
              <CardContent><div className="text-3xl font-bold text-red-600 font-mono">{formatCurrency(totalAllowance)}</div></CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium text-blue-500 flex items-center gap-1">
                  <CheckCircle2 className="h-4 w-4" />{t('정상 회수 예정 잔액')}
                </CardTitle>
              </CardHeader>
              <CardContent><div className="text-3xl font-bold text-blue-600 font-mono">{formatCurrency(buckets[0].amount)}</div></CardContent>
            </Card>
          </div>

          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800 pb-4">
              {t('연체 구간별 대손충당금 계산 대장')}
            </h3>
            {loading ? (
              <div className="space-y-3 py-4"><div className="h-14 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" /></div>
            ) : receivables.length === 0 ? (
              <div
                className={`p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl
                  border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3`}
              >
                <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
                <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('현재 미수금 발생 내역이 없습니다.')}</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
                      <th className="py-2.5 px-3">{t('연체 구분')}</th>
                      <th className="py-2.5 px-3 text-right">{t('채권 금액')}</th>
                      <th className="py-2.5 px-3 text-right">{t('충당금 설정률')}</th>
                      <th className="py-2.5 px-3 text-right">{t('설정 대손충당금')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                    {buckets.map((b, i) => (
                      <tr key={i} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                        <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{b.period}</td>
                        <td className="py-3 px-3 text-right text-neutral-700 dark:text-neutral-300">{formatCurrency(b.amount)}</td>
                        <td className="py-3 px-3 text-right font-bold text-blue-600">{(b.allowanceRate * 100).toFixed(0)}%</td>
                        <td className="py-3 px-3 text-right font-black text-rose-600">{formatCurrency(b.amount * b.allowanceRate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

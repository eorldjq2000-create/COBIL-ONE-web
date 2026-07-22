"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, TrendingDown, DollarSign } from "lucide-react";
import { TreasuryAlert } from '@/components/finance/TreasuryAlert';
import { useLanguage } from "@/contexts/LanguageContext";

interface CashFlow {
  date: string;
  inflow: number; // 입금
  outflow: number; // 출금
  balance: number; // 잔액
}

export default function TreasuryDashboardPage() {
    const { t } = useLanguage();
  const [flows, setFlows] = useState<CashFlow[]>([]);
  const [summary, setSummary] = useState({ totalIn: 0, totalOut: 0, currentBalance: 5000000 });

  useEffect(() => {
    // 14일치 가상 데이터 생성 (Pre-aggregation 시뮬레이션)
    const generateMockData = () => {
      const mock: CashFlow[] = [];
      let balance = 5000000;
      let totalIn = 0;
      let totalOut = 0;

      for (let i = 0; i < 14; i++) {
        const d = new Date();
        d.setDate(d.getDate() + i);
        
        const inflow = Math.floor(Math.random() * 2000000);
        const outflow = Math.floor(Math.random() * 3000000); // 의도적으로 지출을 높여 경고 트리거
        
        balance = balance + inflow - outflow;
        totalIn += inflow;
        totalOut += outflow;

        mock.push({
          date: d.toISOString().split('T')[0],
          inflow,
          outflow,
          balance
        });
      }

      setFlows(mock);
      setSummary({ totalIn, totalOut, currentBalance: balance });
    };

    generateMockData();
  }, []);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            <DollarSign className="h-6 w-6 text-green-500" />
            {t('일일 자금 수지 대시보드 (Treasury)')}</h1>
          <p className="text-sm text-gray-500 mt-1">{t('14일 내 단기 자금 유동성 예측 및 가용 예산 건전성(CS) 모니터링')}</p>
        </div>
      </div>

      {/* ⚠️ 유실되었던 자금 부도 알림 컴포넌트 복원 결합 */}
      <TreasuryAlert />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-500">{t('현재 총 가용 자금')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-gray-900 dark:text-white">₩{(5000000).toLocaleString()}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-green-500 flex items-center gap-1">
              <TrendingUp className="h-4 w-4" />
              {t('14일 내 입금(수금) 예정')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-green-600">₩{summary.totalIn.toLocaleString()}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-red-500 flex items-center gap-1">
              <TrendingDown className="h-4 w-4" />
              {t('14일 내 출금(지출) 예정')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-red-600">₩{summary.totalOut.toLocaleString()}</div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('일별 자금 수지 캘린더 (14일 예측)')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-gray-800 dark:text-gray-400">
                <tr>
                  <th className="px-6 py-3 rounded-tl-lg">{t('일자')}</th>
                  <th className="px-6 py-3 text-right">{t('입금 예상액 (원)')}</th>
                  <th className="px-6 py-3 text-right">{t('출금 예상액 (원)')}</th>
                  <th className="px-6 py-3 text-right rounded-tr-lg">{t('일말 잔액 (원)')}</th>
                </tr>
              </thead>
              <tbody>
                {flows.map((f, idx) => (
                  <tr key={idx} className="bg-white border-b dark:bg-gray-900 dark:border-gray-700">
                    <td className="px-6 py-4 font-medium text-gray-900 dark:text-white">
                      {f.date}
                    </td>
                    <td className="px-6 py-4 text-right text-green-600 font-semibold">+ ₩{f.inflow.toLocaleString()}</td>
                    <td className="px-6 py-4 text-right text-red-500 font-semibold">- ₩{f.outflow.toLocaleString()}</td>
                    <td className={`px-6 py-4 text-right font-bold ${f.balance < 0 ? 'text-red-600' : 'text-blue-600'}`}>
                      ₩{f.balance.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

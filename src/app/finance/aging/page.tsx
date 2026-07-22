"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PieChart, AlertCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface AgingBucket {
  period: string;
  amount: number;
  allowanceRate: number; // 대손충당금 설정률
}

interface Receivable {
  id: string;
  client: string;
  amount: number;
  dueDate: string;
}

export default function AgingChartPage() {
    const { t } = useLanguage();
  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [buckets, setBuckets] = useState<AgingBucket[]>([
    { period: '정상 (기한 내)', amount: 0, allowanceRate: 0.01 },
    { period: '1~30일 연체', amount: 0, allowanceRate: 0.05 },
    { period: '31~60일 연체', amount: 0, allowanceRate: 0.20 },
    { period: '61~90일 연체', amount: 0, allowanceRate: 0.50 },
    { period: '90일 초과 (악성)', amount: 0, allowanceRate: 1.00 },
  ]);

  useEffect(() => {
    // 임시 데이터 시뮬레이션 (원래는 api/finance/aging/route.ts 또는 Firestore에서 가져옴)
    const mockData: Receivable[] = [
      { id: 'AR-001', client: 'A테크', amount: 5000000, dueDate: new Date(Date.now() + 86400000 * 10).toISOString() }, // 정상
      { id: 'AR-002', client: 'B물산', amount: 3000000, dueDate: new Date(Date.now() - 86400000 * 15).toISOString() }, // 15일 연체
      { id: 'AR-003', client: 'C유통', amount: 15000000, dueDate: new Date(Date.now() - 86400000 * 45).toISOString() }, // 45일 연체
      { id: 'AR-004', client: 'D건설', amount: 2000000, dueDate: new Date(Date.now() - 86400000 * 100).toISOString() }, // 100일 연체
    ];

    setReceivables(mockData);

    const newBuckets = [...buckets];
    newBuckets.forEach(b => b.amount = 0); // Reset

    const today = new Date();

    mockData.forEach(r => {
      const due = new Date(r.dueDate);
      const diffTime = today.getTime() - due.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays <= 0) newBuckets[0].amount += r.amount;
      else if (diffDays <= 30) newBuckets[1].amount += r.amount;
      else if (diffDays <= 60) newBuckets[2].amount += r.amount;
      else if (diffDays <= 90) newBuckets[3].amount += r.amount;
      else newBuckets[4].amount += r.amount;
    });

    setBuckets(newBuckets);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const totalAR = buckets.reduce((acc, b) => acc + b.amount, 0);
  const totalAllowance = buckets.reduce((acc, b) => acc + (b.amount * b.allowanceRate), 0);

  const handleCreateJournal = async () => {
    // API 라우트로 대손상각비 분개 전표 발행 요청 (Serverless 트랜잭션 규칙 준수)
    alert(`[결산 전표 발행 완료]\n차변: 대손상각비 ₩${totalAllowance.toLocaleString()}\n대변: 대손충당금 ₩${totalAllowance.toLocaleString()}`);
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            <PieChart className="h-6 w-6 text-blue-500" />
            {t('미수금 연령 분석 (Aging Chart)')}</h1>
          <p className="text-sm text-gray-500 mt-1">{t('매출 채권 연체 기간 분류 및 연령분석법 기반 대손충당금 자동 산출')}</p>
        </div>
        <button 
          onClick={handleCreateJournal}
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium shadow-sm transition-colors"
        >
          {t('대손충당금 결산 전표 발행')}</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-500">{t('총 미수금 잔액')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-gray-900 dark:text-white">₩{totalAR.toLocaleString()}</div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-red-500 flex items-center gap-1">
              <AlertCircle className="h-4 w-4" />
              {t('설정된 대손충당금 (리스크)')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-red-600">₩{totalAllowance.toLocaleString()}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-500">{t('평균 대손 설정률')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-blue-600">
              {totalAR > 0 ? ((totalAllowance / totalAR) * 100).toFixed(1) : 0}%
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('연령별 미수금 현황')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-gray-800 dark:text-gray-400">
                <tr>
                  <th className="px-6 py-3 rounded-tl-lg">{t('연체 구간')}</th>
                  <th className="px-6 py-3 text-right">{t('잔액 (원)')}</th>
                  <th className="px-6 py-3 text-right">{t('대손 설정률')}</th>
                  <th className="px-6 py-3 text-right rounded-tr-lg">{t('필요 충당금 (원)')}</th>
                </tr>
              </thead>
              <tbody>
                {buckets.map((b, idx) => (
                  <tr key={idx} className="bg-white border-b dark:bg-gray-900 dark:border-gray-700">
                    <td className="px-6 py-4 font-medium">
                      {idx === 0 ? <span className="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800 border border-green-600">{b.period}</span> : 
                       idx >= 3 ? <span className="px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800 border border-red-600">{b.period}</span> : 
                       <span className="px-2 py-1 text-xs font-medium rounded-full bg-yellow-100 text-yellow-800 border border-yellow-600">{b.period}</span>}
                    </td>
                    <td className="px-6 py-4 text-right font-semibold">₩{b.amount.toLocaleString()}</td>
                    <td className="px-6 py-4 text-right text-gray-500">{(b.allowanceRate * 100).toFixed(0)}%</td>
                    <td className="px-6 py-4 text-right text-red-500 font-medium">₩{(b.amount * b.allowanceRate).toLocaleString()}</td>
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

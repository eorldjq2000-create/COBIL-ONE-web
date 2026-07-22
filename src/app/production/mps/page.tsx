"use client";

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Factory, CalendarClock, Box } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface ProductionOrder {
  id: string;
  product: string;
  quantity: number;
  dueDate: string;
  requiredMaterial: number;
  availableMaterial: number;
  status: '가능' | '자재부족' | '캐파초과';
}

export default function MpsDashboardPage() {
    const { t } = useLanguage();
  const [orders, setOrders] = useState<ProductionOrder[]>([]);

  useEffect(() => {
    // 임시 MPS 시뮬레이션 (API에서 영업 수주서 + 원자재 DB 연동 필요)
    const mock: ProductionOrder[] = [
      { id: 'SO-001', product: 'A형 센서모듈', quantity: 1500, dueDate: new Date(Date.now() + 86400000 * 3).toISOString(), requiredMaterial: 1500, availableMaterial: 2000, status: '가능' },
      { id: 'SO-002', product: 'B형 컨트롤러', quantity: 500, dueDate: new Date(Date.now() + 86400000 * 5).toISOString(), requiredMaterial: 500, availableMaterial: 100, status: '자재부족' },
      { id: 'SO-003', product: 'C형 하우징', quantity: 10000, dueDate: new Date(Date.now() + 86400000 * 7).toISOString(), requiredMaterial: 10000, availableMaterial: 12000, status: '캐파초과' },
    ];
    setOrders(mock);
  }, []);

  const handleCreateRouting = () => {
    alert("생산 가능한 오더를 공정관리(Routing) 및 작업지시서로 이관합니다.");
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            <Factory className="h-6 w-6 text-purple-500" />
            {t('주생산계획 (MPS) 대시보드')}</h1>
          <p className="text-sm text-gray-500 mt-1">{t('영업 수주와 원자재 재고/공장 캐파를 비교하여 일별 최적 생산 계획 수립')}</p>
        </div>
        <button 
          onClick={handleCreateRouting}
          className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded-lg font-medium shadow-sm transition-colors"
        >
          {t('작업지시 확정 및 배포')}</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-gray-500 flex items-center gap-1">
              <CalendarClock className="h-4 w-4" />
              {t('금주 총 생산 할당량')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-gray-900 dark:text-white">
              {orders.reduce((acc, o) => acc + o.quantity, 0).toLocaleString()} <span className="text-sm font-normal text-gray-500">EA</span>
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-red-500 flex items-center gap-1">
              <Box className="h-4 w-4" />
              {t('자재 부족 지연 리스크')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-red-600">
              {orders.filter(o => o.status === '자재부족').length} <span className="text-sm font-normal text-gray-500">{t('건')}</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-orange-500 flex items-center gap-1">
              <Factory className="h-4 w-4" />
              {t('생산 라인 캐파 초과')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-orange-600">
              {orders.filter(o => o.status === '캐파초과').length} <span className="text-sm font-normal text-gray-500">{t('건')}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t('수주별 MPS (Master Production Schedule) 전개')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-gray-700 uppercase bg-gray-50 dark:bg-gray-800 dark:text-gray-400">
                <tr>
                  <th className="px-6 py-3 rounded-tl-lg">{t('수주 번호')}</th>
                  <th className="px-6 py-3">{t('생산 품목')}</th>
                  <th className="px-6 py-3 text-right">{t('수주 수량')}</th>
                  <th className="px-6 py-3">{t('납기일')}</th>
                  <th className="px-6 py-3 text-right">{t('필요/가용 자재')}</th>
                  <th className="px-6 py-3 text-center rounded-tr-lg">{t('상태 및 판정')}</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o, idx) => (
                  <tr key={idx} className="bg-white border-b dark:bg-gray-900 dark:border-gray-700">
                    <td className="px-6 py-4 font-medium">{o.id}</td>
                    <td className="px-6 py-4">{o.product}</td>
                    <td className="px-6 py-4 text-right font-semibold">{o.quantity.toLocaleString()}</td>
                    <td className="px-6 py-4 text-gray-500">{o.dueDate.split('T')[0]}</td>
                    <td className="px-6 py-4 text-right text-gray-500">
                      <span className={o.availableMaterial < o.requiredMaterial ? 'text-red-500 font-bold' : 'text-green-600'}>
                        {o.availableMaterial.toLocaleString()}
                      </span> / {o.requiredMaterial.toLocaleString()}
                    </td>
                    <td className="px-6 py-4 text-center">
                      {o.status === '가능' ? <span className="px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800 border-green-600 border">{o.status}</span> : 
                       o.status === '자재부족' ? <span className="px-2 py-1 text-xs font-medium rounded-full bg-red-100 text-red-800 border-red-600 border">{o.status}</span> : 
                       <span className="px-2 py-1 text-xs font-medium rounded-full bg-orange-100 text-orange-800 border-orange-500 border">{o.status}</span>}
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

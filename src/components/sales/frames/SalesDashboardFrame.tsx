"use client";

import React, { useMemo } from 'react';
import { CreditCard, ArrowUpRight, Sparkles, BookOpen, ShoppingBag } from "lucide-react";
import dynamic from 'next/dynamic';
import SalesCopilotSection from './sub/SalesCopilotSection';
import { useLanguage } from "@/contexts/LanguageContext";
import { useGuideTour } from "@/contexts/GuideTourContext";
import SalesReportPanel from '@/components/sales/report/SalesReportPanel';

const SalesRevenueChart = dynamic(() => import('./sub/SalesRevenueChart'), {
  ssr: false,
  loading: () => <div className="h-64 w-full animate-pulse bg-neutral-100 dark:bg-neutral-800/40 rounded-xl" />
});

interface SalesDashboardFrameProps {
  salesOrders: any[];
  collections: any[];
  clientReceivables: any[];
  onMoveToOrders: () => void;
  branch?: string;
  salesOrdersTruncated?: boolean;
}

export default function SalesDashboardFrame({ 
  salesOrders, 
  collections, 
  clientReceivables, 
  onMoveToOrders,
  branch = "본사",
  salesOrdersTruncated,
}: SalesDashboardFrameProps) {
  const { t, formatCurrency } = useLanguage();
  const { startTour, openManual } = useGuideTour();

  const handleStartSalesTour = () => {
    startTour([
      {
        title: t("🛍️ 스마트 영업 & 수주 파이프라인 1분 가이드"),
        description: t("리드 발굴부터 견적서 작성, 수주 승인, 수금 채권 관리까지 원스톱으로 처리하는 영업 관리 시스템입니다."),
        moduleKey: "sales",
      },
      {
        title: t("📝 견적 ➔ 수주 원터치 자동 전환"),
        description: t("고객사가 승인한 견적서를 버튼 클릭 한 번으로 수주 주문서로 전환하고 다단계 BOM 마진율을 즉시 분석합니다."),
        moduleKey: "sales",
      },
      {
        title: t("🛡️ 고객사 신용한도(Credit Limit) 가드"),
        description: t("거래처별 미수금 한도를 실시간 대조하여 한도 초과 시 안전하게 주문을 일시 보류합니다."),
        moduleKey: "sales",
      },
    ]);
  };
  // 이번 달 통계 계산
  const { currentMonthRevenue, orderCount, newClientRate, rateChange } = useMemo(() => {
    const now = new Date();
    const thisMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
    
    let revenue = 0;
    let count = 0;
    const clientFirstOrderMap = new Map<string, number>();

    salesOrders.forEach(order => {
      if (order.type !== 'SALE' || order.status === 'CANCELED') return;
      
      const orderTime = order.created_at?.toMillis?.() || 0;
      if (!orderTime) return;

      if (order.client) {
        if (!clientFirstOrderMap.has(order.client) || clientFirstOrderMap.get(order.client)! > orderTime) {
          clientFirstOrderMap.set(order.client, orderTime);
        }
      }

      if (orderTime >= thisMonthStart && order.status === 'APPROVED') {
        revenue += Number(order.amount || 0);
        count++;
      }
    });

    // 신규 고객 확보율 계산 로직
    let newClientsThisMonth = 0;
    clientFirstOrderMap.forEach(time => {
       if (time >= thisMonthStart) newClientsThisMonth++;
    });
    
    const totalClients = clientFirstOrderMap.size || 1;
    const rate = ((newClientsThisMonth / totalClients) * 100).toFixed(1);
    
    return {
      currentMonthRevenue: revenue,
      orderCount: count,
      newClientRate: rate,
      rateChange: 2.1 // 시뮬레이션된 증감률
    };
  }, [salesOrders]);

  return (
    <div className="w-full h-full bg-gray-50 dark:bg-[#0a0a0a] overflow-y-auto no-scrollbar">
      <div className="flex flex-col min-h-full p-4 md:p-6 gap-4">
        {/* 상단 컨트롤 바 */}
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 rounded-xl text-indigo-600 dark:text-indigo-400">
              <ShoppingBag className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-base font-bold text-neutral-900 dark:text-white">{t('스마트 영업 & 수주 파이프라인')}</h1>
              <p className="text-xs text-neutral-400">{t('견적-수주 전환, 고객사 여신 한도 및 실시간 수금 채권 관리')}</p>
            </div>
          </div>

          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={handleStartSalesTour}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 rounded-xl transition shadow-xs"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              {t("✨ 영업 1분 투어 ?")}
            </button>

            <button
              type="button"
              onClick={() => openManual("sales")}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 rounded-xl transition"
            >
              <BookOpen className="w-3.5 h-3.5 text-neutral-500" />
              {t("📖 영업 매뉴얼")}
            </button>
          </div>
        </div>

        {/* Top Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 shrink-0">
        <div 
          onClick={onMoveToOrders}
          className="md:col-span-2 bg-[#5244e0] text-white rounded-2xl p-6 shadow-sm flex flex-col justify-between cursor-pointer hover:bg-[#4639c4] transition-colors h-40 group relative overflow-hidden"
        >
          <div className="absolute right-0 top-0 opacity-10 transform translate-x-4 -translate-y-4">
            <CreditCard className="w-32 h-32" />
          </div>
          <div>
            <p className="text-sm font-bold opacity-90">{t('이번 달 누적 수주액')}</p>
            <h2 className="text-3xl md:text-4xl font-extrabold mt-1 tracking-tight">
              {formatCurrency(currentMonthRevenue)}
            </h2>
            {salesOrdersTruncated && <p className="text-[11px] font-bold opacity-80 mt-1">{t('이번 달 수주가 100건을 넘어 일부만 집계했습니다.')}</p>}
          </div>
          <div className="flex gap-3">
            <div className="bg-white/20 rounded-lg px-3 py-1.5 flex flex-col">
               <span className="text-[10px] font-bold opacity-80">{t('진행중 거래')}</span>
               <span className="text-sm font-bold">{orderCount}{t('건')}</span>
            </div>
            <div className="bg-white/20 rounded-lg px-3 py-1.5 flex flex-col">
               <span className="text-[10px] font-bold opacity-80">{t('자세히 보기')}</span>
               <span className="text-sm font-bold flex items-center gap-1 group-hover:translate-x-1 transition-transform">{t('이동')}<ArrowUpRight className="w-3 h-3"/></span>
            </div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between h-40">
           <p className="text-xs font-bold text-neutral-500">{t('이번 달 신규 고객 확보율')}</p>
           <div className="flex items-end gap-2 mt-2">
             <h3 className="text-3xl font-extrabold text-neutral-900 dark:text-white">{newClientRate}%</h3>
             <span className="text-xs font-bold text-emerald-500 mb-1 flex items-center">
                ▲ {rateChange}%p
             </span>
           </div>
           <p className="text-[10px] text-neutral-400 mt-auto leading-relaxed">
             {t('지난 달 대비 코호트 리텐션 및 신규 영업 성공률이 소폭 상승했습니다.')}</p>
        </div>
      </div>

      {/* Sales Report Panel (SREP1) */}
      <SalesReportPanel />

      {/* Middle Chart */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm shrink-0">
        <h3 className="font-bold text-sm text-neutral-800 dark:text-white mb-4">{t('월간 매출 추이')}</h3>
        <SalesRevenueChart salesOrders={salesOrders} />
      </div>

      {/* Bottom Section */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 flex-1 min-h-[250px]">
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm flex flex-col h-full">
           <h3 className="font-bold text-sm text-neutral-800 dark:text-white flex items-center gap-2 mb-4">
              {t('📄 미수금 발생 거래처 Top 3')}</h3>
           <div className="space-y-3 flex-1 min-h-0 overflow-y-auto no-scrollbar">
             {clientReceivables.filter(c => c.receivable > 0).slice(0, 3).map((client, idx) => (
               <div key={client.name} className="flex justify-between items-center p-3 bg-orange-50/50 dark:bg-orange-950/20 rounded-xl">
                 <div className="flex items-center gap-3">
                   <span className="w-5 h-5 bg-orange-100 dark:bg-orange-900 text-orange-600 dark:text-orange-400 rounded-md flex items-center justify-center text-xs font-bold">
                     {idx + 1}
                   </span>
                   <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">{client.name}</span>
                 </div>
                 <span className="text-xs font-bold text-orange-600 dark:text-orange-400">
                   {formatCurrency(client.receivable)}</span>
               </div>
             ))}
             {clientReceivables.filter(c => c.receivable > 0).length === 0 && (
               <div className="text-center py-8 text-xs font-bold text-neutral-400">
                 {t('현재 미수금이 발생한 거래처가 없습니다.')}</div>
             )}
           </div>
        </div>

        <SalesCopilotSection 
          salesOrders={salesOrders} 
          clientReceivables={clientReceivables}
          branch={branch}
        />
      </div>
      </div>

      {/* Spacer for bottom scroll padding (Epic rule) */}
      <div className="h-[200px] shrink-0 w-full" />
    </div>
  );
}

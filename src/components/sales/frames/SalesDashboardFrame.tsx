"use client";

import React, { useMemo } from 'react';
import { CreditCard, ArrowUpRight } from "lucide-react";
import dynamic from 'next/dynamic';
import SalesCopilotSection from './sub/SalesCopilotSection';
import { useLanguage } from "@/contexts/LanguageContext";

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
}

export default function SalesDashboardFrame({ 
  salesOrders, 
  collections, 
  clientReceivables, 
  onMoveToOrders,
  branch = "본사"
}: SalesDashboardFrameProps) {
    const { t, formatCurrency } = useLanguage();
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

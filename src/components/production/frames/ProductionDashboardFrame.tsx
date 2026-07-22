"use client"

import React from 'react'
import { Package, Activity, AlertCircle } from "lucide-react"
import HeaderWidget from '@/components/dashboard/widgets/HeaderWidget'
import DashboardPieChart from '@/components/DashboardPieChart'
import RelationWidget from '@/components/dashboard/widgets/RelationWidget'
import { useLanguage } from "@/contexts/LanguageContext";

interface ProductionDashboardFrameProps {
  boms: any[]
  orders: any[]
}

export default function ProductionDashboardFrame({ boms, orders }: ProductionDashboardFrameProps) {
    const { t } = useLanguage();
  // 간단한 통계 계산
  const totalBoms = boms.length
  const activeOrders = orders.filter(o => o.status === 'IN_PROGRESS').length
  const completedOrders = orders.filter(o => o.status === 'COMPLETED').length
  const pendingOrders = orders.filter(o => o.status === 'PLANNED').length

  const recentOrders = [...orders]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5)

  return (
    <section 
      id="prod-dashboard" 
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8">
        <div className="min-h-full space-y-6 md:space-y-8">
          
          {/* Header */}
          <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm shrink-0">
            <div className="flex items-center gap-3">
              <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-indigo-600">
                <Package className="w-6 h-6" />
              </div>
              <div>
                <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{t('생산 대시보드')}</h1>
                <p className="text-xs text-gray-400 mt-0.5">{t('전사 생산 지시 및 BOM 레시피 종합 현황')}</p>
              </div>
            </div>
          </div>
          
          {/* Bento Grid Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Left: Pie Chart */}
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between h-full">
              <div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('생산 지시 상태 비율')}</h2>
                <p className="text-xs text-neutral-400">{t('대기/진행/완료 상태 분석')}</p>
              </div>
              <div className="mt-4 flex-grow flex items-center justify-center min-h-[300px]">
                {(() => {
                  const chartData = [
                    { name: '진행 중', value: activeOrders, color: '#3b82f6' },
                    { name: '대기 중', value: pendingOrders, color: '#f97316' },
                    { name: '생산 완료', value: completedOrders, color: '#10b981' },
                  ]
                  return <DashboardPieChart data={chartData} total={orders.length} />
                })()}
              </div>
            </div>

            {/* Right: KPI Summary Cards */}
            <div className="grid grid-rows-2 gap-6 flex-col">
              <HeaderWidget
                title={t('총 BOM 레시피')}
                subtitle={`${totalBoms}종`}
                icon={Package}
                status={t('정상')}
                statusColor="blue"
              />
              <HeaderWidget
                title={t('대기 중인 지시')}
                subtitle={`${pendingOrders}건`}
                icon={AlertCircle}
                status={t('대기')}
                statusColor="yellow"
              />
            </div>
            
          </div>
          
          {/* Bottom Bento */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pb-8">
            <RelationWidget 
              title={t('최근 생산 지시')} 
              items={recentOrders.map(o => ({
                id: o.id,
                title: o.order_number,
                subtitle: `${o.product_name || '미상'} - ${o.target_qty || 0}${o.unit || '개'}`,
                value: o.status === 'COMPLETED' ? '완료' : o.status === 'IN_PROGRESS' ? '진행중' : '대기중'
              }))}
            />
            {/* AuditLogWidget Placeholder to match Warehouse layout */}
            <div className="w-full flex flex-col p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm transition-opacity duration-300 hover:opacity-95">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-3">{t('생산 활동 로그')}</h3>
              <div className="flex flex-col gap-2 max-h-[250px] overflow-y-auto overscroll-contain custom-scrollbar pr-1 items-center justify-center text-neutral-400 text-sm">
                {t('활동 내역이 없습니다.')}</div>
            </div>
          </div>

        </div>

        {/* Spacer for bottom scroll padding */}
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  )
}

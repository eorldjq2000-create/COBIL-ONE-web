"use client"

import React from 'react'
import { Package, Activity, AlertCircle } from "lucide-react"
import dynamic from 'next/dynamic'
import HeaderWidget from '@/components/dashboard/widgets/HeaderWidget'
import RelationWidget from '@/components/dashboard/widgets/RelationWidget'

const DashboardPieChart = dynamic(() => import('@/components/DashboardPieChart'), {
  ssr: false,
  loading: () => <div className="p-10 border border-neutral-200 dark:border-neutral-800 rounded-xl bg-neutral-50 dark:bg-neutral-950 min-h-[300px] animate-pulse" />
})
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";

import { MesWeatherWidget } from '@/components/common/MesWeatherWidget';

import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';

interface ProductionDashboardFrameProps {
  boms: any[]
  orders: any[]
  snapshotData?: any
  onWeatherFetched?: (data: any) => void;
}

export default function ProductionDashboardFrame({ boms = [], orders = [], snapshotData, onWeatherFetched }: ProductionDashboardFrameProps) {
  const { t } = useLanguage();
  const { isDemoMode } = useFeatureFlags();
  const router = useLocalizedRouter();

  const effectiveBoms = boms.length > 0 ? boms : (isDemoMode ? [
    { id: "b-1", name: "스마트 제어 메인 기판 레시피", category: "전자" },
    { id: "b-2", name: "알루미늄 하우징 프레임 레시피", category: "기계" },
    { id: "b-3", name: "리튬이온 배터리 팩 모듈", category: "전원" },
    { id: "b-4", name: "고속 쿨링 팬 조립체", category: "기타" },
    { id: "b-5", name: "친환경 수출 포장재 패키지", category: "포장" }
  ] : []);

  const effectiveOrders = orders.length > 0 ? orders : (isDemoMode ? [
    { id: "po-101", order_number: "PRD-2026-0701", product_name: "스마트 메인 제어반 모듈", target_qty: 150, unit: "개", status: "IN_PROGRESS", created_at: "2026-07-22" },
    { id: "po-102", order_number: "PRD-2026-0702", product_name: "알루미늄 프레임 세트", target_qty: 300, unit: "조", status: "PLANNED", created_at: "2026-07-22" },
    { id: "po-103", order_number: "PRD-2026-0703", product_name: "고용량 리튬 배터리 팩", target_qty: 80, unit: "개", status: "COMPLETED", created_at: "2026-07-21" },
    { id: "po-104", order_number: "PRD-2026-0704", product_name: "통합 광학 센서 어셈블리", target_qty: 200, unit: "개", status: "IN_PROGRESS", created_at: "2026-07-20" },
    { id: "po-105", order_number: "PRD-2026-0705", product_name: "전원 공급용 케이블 하네스", target_qty: 500, unit: "M", status: "COMPLETED", created_at: "2026-07-19" },
  ] : []);

  const totalBoms = effectiveBoms.length
  const activeOrders = effectiveOrders.filter(o => o.status === 'IN_PROGRESS').length
  
  // 당월 스냅샷(과거 누적) + 현재 활성(이번 달) 완료 건수 병합 (Hybrid Read)
  const currentMonthCompleted = effectiveOrders.filter(o => o.status === 'COMPLETED').length
  const pastCumulativeCompleted = snapshotData?.cumulative_completed_count || 0
  const completedOrders = pastCumulativeCompleted + currentMonthCompleted
  
  const pendingOrders = effectiveOrders.filter(o => o.status === 'PLANNED').length
  
  // 전체 건수는 이제 단순 orders.length가 아님
  const totalOrdersCount = activeOrders + pendingOrders + completedOrders

  const recentOrders = [...effectiveOrders]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5)

  return (
    <section 
      id="prod-dashboard" 
      className="w-full shrink-0"
    >
      <main className="w-full max-w-7xl mx-auto p-4 md:p-8">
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
            
            <div className="w-full md:w-auto">
              <MesWeatherWidget onDataFetched={onWeatherFetched} />
            </div>
          </div>
          
          {/* Bento Grid Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            
            {/* Left: Pie Chart */}
            <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm flex flex-col justify-between h-full">
              <div>
                <h2 className="text-lg font-bold text-neutral-900 dark:text-white">{t('생산 지시 상태 비율')}</h2>
                <p className="text-xs text-neutral-400">
                  {t('대기/진행/완료 상태 분석')}
                  {!snapshotData && (
                    <span className="ml-1 text-[10px] text-amber-500 font-normal">
                      {t('(과거 누적 집계 준비 중)')}
                    </span>
                  )}
                </p>
              </div>
              <div className="mt-4 flex-grow flex items-center justify-center min-h-[300px]">
                {(() => {
                  const chartData = [
                    { name: '진행 중', value: activeOrders, color: '#3b82f6' },
                    { name: '대기 중', value: pendingOrders, color: '#f97316' },
                    { name: '생산 완료', value: completedOrders, color: '#10b981' },
                  ]
                  return <DashboardPieChart data={chartData} total={totalOrdersCount} />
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
              onItemClick={(item) => router.push(`/production?tab=orders&focus=${item.id}`)}
            />
            {/* AuditLogWidget Placeholder to match Warehouse layout */}
            <div className="w-full flex flex-col p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm transition-opacity duration-300 hover:opacity-95">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 mb-3">{t('생산 활동 로그')}</h3>
              <div className="flex flex-col gap-2 max-h-[250px] overflow-y-auto overscroll-contain custom-scrollbar pr-1 items-center justify-center text-neutral-400 text-sm">
                {t('활동 내역이 없습니다.')}</div>
            </div>
          </div>

        </div>
      </main>
    </section>
  )
}

"use client"

import React from 'react'
import { Package, Activity, AlertCircle, TrendingUp } from "lucide-react"
import DetailDashboardTemplate from '@/components/common/DetailDashboardTemplate'
import HeaderWidget from '@/components/dashboard/widgets/HeaderWidget'
import ProgressWidget from '@/components/dashboard/widgets/ProgressWidget'
import RelationWidget from '@/components/dashboard/widgets/RelationWidget'

interface ProductionDashboardFrameProps {
  boms: any[]
  orders: any[]
}

export default function ProductionDashboardFrame({ boms, orders }: ProductionDashboardFrameProps) {
  // 간단한 통계 계산
  const totalBoms = boms.length
  const activeOrders = orders.filter(o => o.status === 'in_progress').length
  const completedOrders = orders.filter(o => o.status === 'completed').length
  const pendingOrders = orders.filter(o => o.status === 'pending').length

  const recentOrders = [...orders]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5)

  return (
    <div id="prod-dashboard" className="w-full h-full snap-start relative pt-[calc(env(safe-area-inset-top)+1rem)] pb-[env(safe-area-inset-bottom)] overscroll-y-none">
      <div className="absolute inset-0 max-w-5xl mx-auto h-full flex flex-col px-4 sm:px-6">
        <DetailDashboardTemplate id="prod-dashboard-template">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 w-full pt-4">
            
            {/* 1. 생산 진행 현황 (Progress) */}
            <div className="md:col-span-2">
              <ProgressWidget 
                title={`진행 중인 생산 지시 (${activeOrders}건 가동 중)`}
                progressPercentage={orders.length ? Math.round((completedOrders / orders.length) * 100) : 0}
                steps={[
                  { label: "지시 대기", completed: true },
                  { label: "생산 가동", completed: activeOrders > 0, current: activeOrders > 0 },
                  { label: "생산 완료", completed: completedOrders > 0 && activeOrders === 0 }
                ]}
              />
            </div>
            
            {/* 2. 등록된 BOM 레시피 */}
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm hover:shadow transition-shadow">
              <div className="flex items-center gap-3 mb-2 text-gray-500">
                <Package className="w-5 h-5" />
                <h3 className="font-semibold text-sm">총 BOM 레시피</h3>
              </div>
              <p className="text-3xl font-black text-gray-900 dark:text-white mt-4">{totalBoms}<span className="text-sm font-medium text-gray-400 ml-1">종</span></p>
            </div>
            
            {/* 3. 대기 중인 생산 지시 */}
            <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm hover:shadow transition-shadow">
              <div className="flex items-center gap-3 mb-2 text-gray-500">
                <AlertCircle className="w-5 h-5 text-amber-500" />
                <h3 className="font-semibold text-sm">대기 중인 지시</h3>
              </div>
              <p className="text-3xl font-black text-gray-900 dark:text-white mt-4">{pendingOrders}<span className="text-sm font-medium text-gray-400 ml-1">건</span></p>
            </div>
            
            {/* 4. 최근 생산 지시 목록 */}
            <div className="md:col-span-2 lg:col-span-4 h-64 mt-4">
              <RelationWidget 
                title="최근 생산 지시" 
                items={recentOrders.map(o => ({
                  id: o.id,
                  title: o.order_number,
                  subtitle: `${o.product_name} - ${o.target_qty}${o.unit}`,
                  value: o.status === 'completed' ? '완료' : o.status === 'in_progress' ? '진행중' : '대기중'
                }))}
              />
            </div>

          </div>
        </DetailDashboardTemplate>
      </div>
    </div>
  )
}

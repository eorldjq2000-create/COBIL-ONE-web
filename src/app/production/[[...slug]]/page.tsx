"use client"

import React, { Suspense } from 'react'
import { useParams } from 'next/navigation'
import SubscriptionGuard from "@/components/SubscriptionGuard"
import { useProduction } from '@/hooks/useProduction'
import { Lock } from "lucide-react"
import SnapScrollContainer from '@/components/common/SnapScrollContainer'
import ProductionDashboardFrame from '@/components/production/frames/ProductionDashboardFrame'
import ProductionBomFrame from '@/components/production/frames/ProductionBomFrame'
import ProductionOrdersFrame from '@/components/production/frames/ProductionOrdersFrame'

function ProductionContent() {
  const productionState = useProduction()
  const { appUser, hasCustomPermission } = productionState
  const params = useParams()
  const slug = params?.slug as string[] | undefined
  
  // 새로고침 시 주소창 slug 기반으로 정확한 initialId 동적 바인딩
  const initialId = slug ? `prod-${slug[0]}` : 'prod-dashboard'

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br/>
          대표자(마스터) 또는 관리자에게 권한 부여를 요청해 주세요.
        </p>
      </div>
    )
  }

  const handleSnapChange = (id: string) => {
    const route = id.replace('prod-', '')
    const newUrl = (route === 'dashboard') ? '/production' : `/production/${route}`
    window.history.replaceState(null, '', newUrl)
  }

  return (
    <SubscriptionGuard moduleId="production">
      <SnapScrollContainer onSnapChange={handleSnapChange} initialId={initialId}>
        <ProductionDashboardFrame boms={productionState.boms} orders={productionState.orders} />
        <ProductionBomFrame {...productionState} />
        <ProductionOrdersFrame {...productionState} />
      </SnapScrollContainer>
    </SubscriptionGuard>
  )
}

export default function ProductionModule() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">로딩 중...</div>}>
      <ProductionContent />
    </Suspense>
  )
}

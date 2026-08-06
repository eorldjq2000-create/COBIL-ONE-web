"use client"

import React, { Suspense } from 'react'
import { useParams, useSearchParams, useRouter } from 'next/navigation'
import SubscriptionGuard from "@/components/SubscriptionGuard"
import { useProduction } from '@/hooks/useProduction'
import { Lock } from "lucide-react"
import SnapScrollContainer from '@/components/common/SnapScrollContainer'
import ProductionDashboardFrame from '@/components/production/frames/ProductionDashboardFrame'
import ProductionBomFrame from '@/components/production/frames/ProductionBomFrame'
import ProductionOrdersFrame from '@/components/production/frames/ProductionOrdersFrame'
import ProductionShadowTrackerFrame from '@/components/production/frames/ProductionShadowTrackerFrame'
import Footer from '@/components/Footer'
import { useLanguage } from "@/contexts/LanguageContext";
import MpsContent from '@/app/[lang]/production/mps/page'
import RoutingContent from '@/app/[lang]/production/routing/page'
import ProductionMRPPage from '@/app/[lang]/production/mrp/page'

import { MesWeatherData } from '@/app/api/external-apis/weather/route'
import { evaluateMesClimateSafeguard } from '@/lib/production/mesClimateSafeguard'

function ProductionContent() {
    const router = useRouter();
    const { t } = useLanguage();
  const productionState = useProduction()
  const { appUser, hasCustomPermission } = productionState
  const params = useParams()
  const searchParams = useSearchParams()
  const slug = params?.slug as string[] | undefined
  const tabParam = searchParams.get('tab')
  
  // 실시간 기상 센서 수신 데이터 상태
  const [realtimeEnv, setRealtimeEnv] = React.useState<MesWeatherData | null>(null);

  // 산안법 연동 공장 환경 안전점검 가드 (기상청 API 실시간 데이터 피드)
  const climateSafeguard = evaluateMesClimateSafeguard({
    processName: 'MES 메인 제조 생산라인',
    tempCelsius: realtimeEnv?.tempCelsius ?? 27,
    humidityPct: realtimeEnv?.humidityPct ?? 65,
    pm10: realtimeEnv?.pm10 ?? 30
  });
  
  // 주소창 slug 및 ?tab= 쿼리 기반으로 정확한 initialId 동적 바인딩
  const activeTab = tabParam || (slug ? slug[0] : 'dashboard')
  const initialId = `prod-${activeTab}`

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('이 메뉴를 열람할 권한이 부여되지 않았습니다.')}<br/>
          {t('대표자(마스터) 또는 관리자에게 권한 부여를 요청해 주세요.')}</p>
      </div>
    )
  }

  const handleSnapChange = (id: string) => {
    const route = id.replace('prod-', '')
    const newUrl = route === 'dashboard' ? '/production' : `/production?tab=${route}`
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  }

  React.useEffect(() => {
    // 숏츠 뷰 전용 글로벌 스크롤 및 외부 푸터 강제 비활성화
    document.body.style.overflow = "hidden"
    const globalFooter = document.getElementById("global-footer")
    if (globalFooter) globalFooter.style.display = "none"
    return () => {
      document.body.style.overflow = ""
      if (globalFooter) globalFooter.style.display = ""
    }
  }, [])

  return (
    <SubscriptionGuard moduleId="production">
      {climateSafeguard.actionType !== 'NORMAL' && (
        <div className={`p-3 text-xs font-bold flex items-center justify-between z-40 relative ${
          climateSafeguard.badgeColor === 'rose' 
            ? 'bg-rose-600 text-white animate-pulse' 
            : 'bg-amber-500 text-white'
        }`}>
          <span>{climateSafeguard.title} — {climateSafeguard.guideline}</span>
          <span className="bg-black/20 px-2 py-0.5 rounded text-[10px]">산업안전보건법 연동</span>
        </div>
      )}
      <SnapScrollContainer onSnapChange={handleSnapChange} initialId={initialId}>
        <ProductionDashboardFrame boms={productionState.boms} orders={productionState.orders} snapshotData={productionState.snapshotData} onWeatherFetched={(data) => setRealtimeEnv(data)} />
        
        <section id="prod-mps" className="w-full min-h-[100dvh] relative snap-start" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
          <div className="h-[100dvh] w-full overflow-hidden bg-gray-50 dark:bg-neutral-950">
            <MpsContent />
          </div>
        </section>

        <section id="prod-routing" className="w-full min-h-[100dvh] relative snap-start" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
          <div className="h-[100dvh] w-full overflow-hidden bg-gray-50 dark:bg-neutral-950">
            <RoutingContent />
          </div>
        </section>

        <ProductionBomFrame {...productionState} />
        <ProductionOrdersFrame {...productionState} />
        
        <section id="prod-mrp" className="w-full min-h-[100dvh] relative snap-start" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
          <div className="h-[100dvh] w-full overflow-hidden bg-gray-50 dark:bg-neutral-950">
            <ProductionMRPPage />
          </div>
        </section>

        <ProductionShadowTrackerFrame />

        {/* 푸터 슬라이드: 마지막에 부드럽게 이어지도록 포함 */}
        <section 
          id="prod-footer"
          className="w-full shrink-0 bg-gray-900"
          style={{ scrollSnapAlign: "end" }}
        >
          <Footer />
        </section>
      </SnapScrollContainer>
    </SubscriptionGuard>
  )
}

export default function ProductionModule() {
    const { t } = useLanguage();
  return (
    <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
      <ProductionContent />
    </Suspense>
  )
}

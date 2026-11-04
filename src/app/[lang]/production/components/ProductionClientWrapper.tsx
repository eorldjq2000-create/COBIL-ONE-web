"use client";
import React from 'react';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useProduction } from '@/hooks/useProduction';
import { Lock } from "lucide-react";
import SnapScrollContainer from '@/components/common/SnapScrollContainer';
import ProductionDashboardFrame from '@/components/production/frames/ProductionDashboardFrame';
import ProductionBomFrame from '@/components/production/frames/ProductionBomFrame';
import ProductionOrdersFrame from '@/components/production/frames/ProductionOrdersFrame';
import Footer from '@/components/Footer';
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from '@/contexts/FeatureFlagContext'; import { hasPermission } from '@/utils/permissions';
import FirstDataEmptyState from '@/components/common/FirstDataEmptyState';
import { MesWeatherData } from '@/app/api/external-apis/weather/route';
import { evaluateMesClimateSafeguard } from '@/lib/production/mesClimateSafeguard';

export function ProductionClientWrapper() {
  const router = useRouter();
  const { t } = useLanguage();
  const { isDemoMode } = useFeatureFlags();
  const productionState = useProduction();
  const { appUser, hasCustomPermission } = productionState;
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const searchParams = useSearchParams();
  const slug = params?.slug as string[] | undefined;
  const tabParam = searchParams.get('tab');
  
  // 실시간 기상 센서 수신 데이터 상태
  const [realtimeEnv, setRealtimeEnv] = React.useState<MesWeatherData | null>(null);
  const handleWeatherFetched = React.useCallback((data: MesWeatherData) => {
    setRealtimeEnv(data);
  }, []);

  // 산안법 연동 공장 환경 안전점검 가드 (기상청 API 실시간 데이터 피드)
  const climateSafeguard = evaluateMesClimateSafeguard({
    processName: 'MES 메인 제조 생산라인',
    tempCelsius: realtimeEnv?.tempCelsius ?? 27,
    humidityPct: realtimeEnv?.humidityPct ?? 65,
    pm10: realtimeEnv?.pm10 ?? 30
  });
  
  // 주소창 slug 및 ?tab= 쿼리 기반으로 정확한 initialId 동적 바인딩
  const rawTab = tabParam || (slug ? slug[0] : 'dashboard');
  const activeTab = rawTab === 'bom' ? 'boms' : rawTab;
  const initialId = `prod-${activeTab}`;

  if (appUser && !hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('이 메뉴를 열람할 권한이 부여되지 않았습니다.')}<br/>
          {t('대표자(마스터) 또는 관리자에게 권한 부여를 요청해 주세요.')}</p>
      </div>
    );
  }

  const handleSnapChange = (id: string) => {
    const route = id.replace('prod-', '');
    const newUrl = route === 'dashboard' ? `/${lang}/production` : `/${lang}/production?tab=${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  };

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
      <FirstDataEmptyState isEmpty={!productionState.loading && !isDemoMode && (productionState.boms?.length ?? 0) === 0}
        message={t('아직 등록된 BOM 이 없습니다')} actionLabel={t('BOM 등록하기')} href={`/${lang}/production?tab=bom`}
        canCreate={hasPermission(appUser, 'canWriteProduction')} />
      <SnapScrollContainer onSnapChange={handleSnapChange} initialId={initialId}>
        <section id="prod-dashboard" className="w-full shrink-0">
          <ProductionDashboardFrame boms={productionState.boms} orders={productionState.orders} snapshotData={productionState.snapshotData} onWeatherFetched={handleWeatherFetched} />
        </section>
        <section id="prod-boms" className="w-full shrink-0">
          <ProductionBomFrame {...productionState} />
        </section>
        <section id="prod-orders" className="w-full shrink-0">
          <ProductionOrdersFrame {...productionState} />
        </section>

        {/* 푸터 슬라이드: 마지막에 부드럽게 이어지도록 포함 */}
        <section 
          id="prod-footer"
          className="w-full shrink-0 bg-gray-900"
        >
          <Footer />
        </section>
      </SnapScrollContainer>
    </SubscriptionGuard>
  );
}

"use client";

import React, { useEffect, useRef, useState, useMemo } from 'react';
import SnapScrollContainer from '@/components/common/SnapScrollContainer';
import SalesDashboardFrame from '@/components/sales/frames/SalesDashboardFrame';
import SalesOrdersFrame from '@/components/sales/frames/SalesOrdersFrame';
import SalesApprovalsFrame from '@/components/sales/frames/SalesApprovalsFrame';
import SalesCollectionsFrame from '@/components/sales/frames/SalesCollectionsFrame';
import SalesShipmentFrame from '@/components/sales/frames/SalesShipmentFrame';
import SalesCrmFrame from '@/components/sales/frames/SalesCrmFrame';
import PriceListFrame from '@/components/sales/price-list/PriceListFrame';
import SalesTargetCard from '@/components/sales/SalesTargetCard';
import { useSalesDashboard } from '@/hooks/useSalesDashboard';
import { Lock, CreditCard } from 'lucide-react';
import Footer from '@/components/Footer';
import CollectionFormModal from '@/components/sales/CollectionFormModal';
import { useLanguage } from "@/contexts/LanguageContext";
import { useSearchParams, useRouter, useParams } from 'next/navigation';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { hasPermission } from '@/utils/permissions';
import FirstDataEmptyState from '@/components/common/FirstDataEmptyState';

interface SalesClientWrapperProps {
  initialSlug: string;
}

export default function SalesClientWrapper({ initialSlug }: SalesClientWrapperProps) {
  const router = useRouter();
  const { t } = useLanguage();
  const { isDemoMode } = useFeatureFlags();
  const lang = (useParams()?.lang as string) || 'ko';
  const searchParams = useSearchParams();
  const tabParam = searchParams?.get('tab');

  const {
    salesOrders,
    salesOrdersTruncated,
    inventoryOrders,
    clients,
    collections,
    clientReceivables,
    hasCustomPermission,
    canWrite,
    canApproveOrders,
    loading,
    loadSalesOrders,
    handleCreateCollection, handleDeleteCollection,
    handleCreateSalesOrder, handleDeleteSalesOrder,
    search, setSearch, isSubmitting, isSubmittingCollection,
    showCollectionForm, setShowCollectionForm, form, setForm, colForm, setColForm, appUser
  } = useSalesDashboard() as any;
  
  // URL tabParam 또는 slug에 맞춰 initialId 계산
  const activeSlug = tabParam || initialSlug || "dashboard";
  const initialId = `sales-${activeSlug}`;

  const handleSnapChange = (id: string) => {
    const route = id.replace('sales-', '');
    const newUrl = route === 'dashboard' ? '/sales' : `/sales?tab=${route}`;
    
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  };

  const handleMoveToFrame = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'auto' });
      handleSnapChange(id);
    }
  };

  // URL 탭 변경 시 자동 프레임 점프
  useEffect(() => {
    const targetId = `sales-${activeSlug}`;
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'auto' });
    }
  }, [activeSlug]);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    const globalFooter = document.getElementById("global-footer");
    if (globalFooter) globalFooter.style.display = "none";
    return () => {
      document.body.style.overflow = "";
      if (globalFooter) globalFooter.style.display = "";
    };
  }, []);

  if (!hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          {t('이 메뉴를 열람할 권한이 부여되지 않았습니다.')}<br />{t('최고관리자 또는 부서장에게 권한 설정을 요청하세요.')}</p>
      </div>
    );
  }

  return (
    <>
      <SnapScrollContainer 
        initialId={initialId} 
        onSnapChange={handleSnapChange}
        className={showCollectionForm ? '!snap-none' : ''}
      >
      {/* 1. 영업 대시보드 */}
      <section id="sales-dashboard" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
        <SalesTargetCard role={appUser?.role} />
        <FirstDataEmptyState isEmpty={!loading && !isDemoMode && salesOrders?.length === 0} message={t('아직 수주가 없습니다')}
          actionLabel={t('첫 수주 등록')} href={`/${lang}/sales?tab=orders`} canCreate={hasPermission(appUser, 'canWriteSales')} />
        <SalesDashboardFrame salesOrders={salesOrders} salesOrdersTruncated={salesOrdersTruncated} collections={collections} clientReceivables={clientReceivables}
          onMoveToOrders={() => handleMoveToFrame('sales-orders')} branch={appUser?.branch || "본사"} />
      </section>

      {/* 2. 주문/수주 관리 (폼 + 리스트) */}
      <section id="sales-orders" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
        <SalesOrdersFrame 
          salesOrders={salesOrders}
          clients={clients}
          canWrite={canWrite}
          search={search}
          setSearch={setSearch}
          isSubmitting={isSubmitting}
          form={form}
          setForm={setForm}
          handleCreateSalesOrder={handleCreateSalesOrder}
        />
      </section>

      {/* 3. 발주 결재함 */}
      <section id="sales-approvals" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
        <SalesApprovalsFrame 
           inventoryOrders={inventoryOrders}
           canApproveOrders={canApproveOrders}
           loadSalesOrders={loadSalesOrders}
           company_code={appUser?.company_code}
           salesOrders={salesOrders}
        />
      </section>

      {/* 4. 수금 관리 */}
      <section id="sales-collections" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
        <SalesCollectionsFrame 
           collections={collections}
           clientReceivables={clientReceivables}
           canWrite={canWrite}
           setShowCollectionForm={setShowCollectionForm}
           handleDeleteCollection={handleDeleteCollection}
        />
      </section>

      {/* 5. 물류 출하 지시 관리 */}
      <section id="sales-shipment" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
        <SalesShipmentFrame
           salesOrders={salesOrders}
           canWrite={canWrite}
           onRefresh={loadSalesOrders}
        />
      </section>

      {/* 6. 스마트 CRM & 영업 파이프라인 */}
      <section id="sales-crm" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
        <SalesCrmFrame canWrite={canWrite} />
      </section>

      {/* 7. 거래처별 단가표 */}
      <section id="sales-pricing" className="w-full h-[100dvh] shrink-0 overflow-hidden" style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}>
        <PriceListFrame canWrite={Boolean(canWrite && canApproveOrders)} />
      </section>

      {/* 푸터 슬라이드: 마지막에 부드럽게 이어지도록 포함 */}
      <section 
        id="sales-footer"
        className="w-full shrink-0 bg-gray-900"
        style={{ scrollSnapAlign: "end" }}
      >
        <Footer />
      </section>
    </SnapScrollContainer>

    {/* 수금 등록 팝업 모달 (SnapScrollContainer 외부에 배치하여 렌더링 시 스크롤 점프 방지) */}
    {showCollectionForm && (
      <CollectionFormModal 
        colForm={colForm}
        setColForm={setColForm}
        clients={clients}
        onClose={() => setShowCollectionForm(false)}
        onSubmit={handleCreateCollection}
        isSubmitting={isSubmittingCollection}
      />
    )}
    </>
  );
}

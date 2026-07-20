"use client";

import React, { useEffect, useRef, useState, useMemo } from 'react';
import SnapScrollContainer from '@/components/common/SnapScrollContainer';
import SalesDashboardFrame from '@/components/sales/frames/SalesDashboardFrame';
import SalesOrdersFrame from '@/components/sales/frames/SalesOrdersFrame';
import SalesApprovalsFrame from '@/components/sales/frames/SalesApprovalsFrame';
import SalesCollectionsFrame from '@/components/sales/frames/SalesCollectionsFrame';
import { useSalesDashboard } from '@/hooks/useSalesDashboard';
import { Lock, CreditCard } from 'lucide-react';
import Footer from '@/components/Footer';

interface SalesClientWrapperProps {
  initialSlug: string;
}

export default function SalesClientWrapper({ initialSlug }: SalesClientWrapperProps) {
  const {
    salesOrders,
    inventoryOrders,
    clients,
    collections,
    clientReceivables,
    hasCustomPermission,
    canWrite,
    canApproveOrders,
    loadSalesOrders,
    handleCreateCollection,
    handleDeleteCollection,
    handleCreateSalesOrder,
    handleDeleteSalesOrder,
    search, setSearch,
    isSubmitting,
    isSubmittingCollection,
    form, setForm,
    colForm, setColForm,
    appUser // Assuming useSalesDashboard exports this, or we can just pass "본사" as fallback
  } = useSalesDashboard() as any; // Cast to any to avoid type errors if appUser is not exported directly but we need it, though we can just use the branch from auth
  
  const initialId = `sales-${initialSlug}`;

  const handleSnapChange = (id: string) => {
    const route = id.replace('sales-', '');
    const newUrl = route === 'dashboard' ? '/sales' : `/sales/${route}`;
    
    if (window.location.pathname !== newUrl) {
      window.history.replaceState(null, '', newUrl);
      // 사이드바 동기화를 위한 강제 popstate 이벤트 발송 (Next.js 라우터 노크)
      window.dispatchEvent(new Event('popstate'));
    }
  };

  const handleMoveToFrame = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'auto' }); // 덜덜 떨림 방지를 위해 auto 즉시 점프 적용
      handleSnapChange(id);
    }
  };

  if (!hasCustomPermission) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4">
        <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
        <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">접근 권한이 없습니다</h2>
        <p className="text-neutral-500 dark:text-neutral-400">
          이 메뉴를 열람할 권한이 부여되지 않았습니다.<br />최고관리자 또는 부서장에게 권한 설정을 요청하세요.
        </p>
      </div>
    );
  }

  return (
    <SnapScrollContainer initialId={initialId} onSnapChange={handleSnapChange}>
      {/* 1. 영업 대시보드 */}
      <div id="sales-dashboard" className="h-[100dvh] snap-center shrink-0 w-full overflow-hidden">
        <SalesDashboardFrame 
          salesOrders={salesOrders} 
          collections={collections} 
          clientReceivables={clientReceivables} 
          onMoveToOrders={() => handleMoveToFrame('sales-orders')}
          branch={appUser?.branch || "본사"}
        />
      </div>

      {/* 2. 주문/수주 관리 (폼 + 리스트) */}
      <div id="sales-orders" className="h-[100dvh] snap-center shrink-0 w-full overflow-hidden">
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
      </div>

      {/* 3. 발주 결재함 */}
      <div id="sales-order-approvals" className="h-[100dvh] snap-center shrink-0 w-full overflow-hidden">
        <SalesApprovalsFrame 
           inventoryOrders={inventoryOrders}
           canApproveOrders={canApproveOrders}
           loadSalesOrders={loadSalesOrders}
        />
      </div>

      {/* 4. 수금 관리 */}
      <div id="sales-collections" className="h-[100dvh] snap-center shrink-0 w-full overflow-hidden">
        <SalesCollectionsFrame 
           collections={collections}
           clients={clients}
           clientReceivables={clientReceivables}
           canWrite={canWrite}
           isSubmittingCollection={isSubmittingCollection}
           handleCreateCollection={handleCreateCollection}
           handleDeleteCollection={handleDeleteCollection}
        />
      </div>
    </SnapScrollContainer>
  );
}

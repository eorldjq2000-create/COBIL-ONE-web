'use client';

import React, { use } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import ClientsContent from '@/components/warehouse/ClientsContent';
import BranchTransferContent from '@/components/warehouse/BranchTransferContent';
import TransactionsContent from '@/components/warehouse/TransactionsContent';
import WarehouseDashboardContent from '@/components/warehouse/WarehouseDashboardContent';

interface DynamicWarehousePageProps {
  params: Promise<{
    lang: string;
    slug?: string[];
  }>;
}

export default function DynamicWarehousePage({ params }: DynamicWarehousePageProps) {
  const resolvedParams = use(params);
  const slug = resolvedParams.slug || [];
  const activeSubRoute = slug[0] || '';

  // 1. 거래처 관리 동적 라우팅 연동 (/warehouse/clients)
  if (activeSubRoute === 'clients') {
    return (
      <SubscriptionGuard moduleId="scm">
        <ClientsContent />
      </SubscriptionGuard>
    );
  }

  // 2. 지점 간 재고이동 동적 라우팅 연동 (/warehouse/branch-transfer)
  if (activeSubRoute === 'branch-transfer') {
    return (
      <SubscriptionGuard moduleId="scm">
        <BranchTransferContent />
      </SubscriptionGuard>
    );
  }

  // 3. 입출고 및 거래 내역 동적 라우팅 연동 (/warehouse/transactions)
  if (activeSubRoute === 'transactions') {
    return (
      <SubscriptionGuard moduleId="scm">
        <TransactionsContent />
      </SubscriptionGuard>
    );
  }

  // 4. 재고 대시보드 동적 라우팅 연동 (/warehouse, /warehouse/dashboard 및 기타 창고 하위 경로)
  return <WarehouseDashboardContent />;
}

'use client';

import React, { Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { Car } from "lucide-react";
import { RentalAgingCard } from "./components/RentalAgingCard";
import { VehicleLimitCard } from "./components/VehicleLimitCard";
import { ResignationMigrationCard } from "./components/ResignationMigrationCard";
import { AsPartsDeductCard } from "./components/AsPartsDeductCard";
import { useLanguage } from '@/contexts/LanguageContext';

function AssetsContent() {
  const { t } = useLanguage();
  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
      {/* 상단 헤더 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-indigo-50 dark:bg-indigo-900/30 rounded-lg text-indigo-650">
            <Car className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-gray-900 dark:text-white">{t('법인 자산 및 자금 관리 Portal')}</h1>
            <p className="text-xs text-gray-400 mt-0.5">{t('대여 시효 관리, 법인차량 비용 한도 검증 및 비관적 재고 락 제어')}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <RentalAgingCard />
        <VehicleLimitCard />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ResignationMigrationCard />
        <AsPartsDeductCard />
      </div>
    </div>
  );
}

export default function AssetsPage() {
  const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="finance">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">{t('자산 대시보드 로딩 중...')}</div>}>
        <AssetsContent />
      </Suspense>
    </SubscriptionGuard>
  );
}

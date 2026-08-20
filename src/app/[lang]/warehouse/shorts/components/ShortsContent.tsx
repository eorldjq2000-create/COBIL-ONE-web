"use client";

import React, { Suspense } from "react";
import { CheckCircle2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import DetailDashboardTemplate from "@/components/common/DetailDashboardTemplate";
import { HeaderWidget, ProgressWidget, RelationWidget, AuditLogWidget } from "@/components/common/DetailWidgets";
import { useShortsItems } from "./useShortsItems";

function ShortsDashboardContent() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const { items, loading, totalMonitoredCount } = useShortsItems({
    company_code: appUser?.company_code,
    userName: appUser?.user_name,
    formatCurrency,
    t,
  });

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="p-8 bg-white dark:bg-neutral-900 rounded-2xl shadow border border-neutral-200 dark:border-neutral-800 animate-pulse text-center w-full max-w-lg">
          <div className="h-6 bg-neutral-200 dark:bg-neutral-800 rounded w-1/2 mx-auto mb-4" />
          <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-3/4 mx-auto mb-2" />
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="flex items-center justify-center h-full p-8">
        <div className="p-8 text-center bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm max-w-md w-full space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-7 h-7" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
              {t('전체 재고 안전')}
            </h2>
            <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
              {t('재고 부족 또는 품절 품목이 없습니다.')}
            </p>
            <p className="text-xs text-neutral-400 dark:text-neutral-500">
              {t('현재 모든 자재 및 상품의 수량이 안전 재고 이상으로 유지되고 있습니다.')}
            </p>
          </div>
          {totalMonitoredCount > 0 && (
            <div className="pt-2">
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                {t('총')} {totalMonitoredCount.toLocaleString()}{t('개 품목 실시간 모니터링 중')}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <SnapScrollContainer onSnapChange={(id: string) => console.log("Snapped to:", id)}>
      {items.map((item) => (
        <DetailDashboardTemplate key={item.id} id={item.id}>
          <HeaderWidget
            title={item.title}
            status={item.status}
            assignee={item.assignee}
            date={item.date}
          />
          <ProgressWidget progress={item.progress} />
          <div className="flex flex-col md:flex-row gap-4 flex-1 min-h-0">
            <RelationWidget items={item.relations} />
            <AuditLogWidget logs={item.logs} />
          </div>
        </DetailDashboardTemplate>
      ))}
    </SnapScrollContainer>
  );
}

export default function ShortsContent() {
  const { t } = useLanguage();
  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-neutral-50 dark:bg-black">
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-500/20 dark:bg-blue-600/10 rounded-full blur-[100px] pointer-events-none" />
      <div className="absolute bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-purple-500/20 dark:bg-purple-600/10 rounded-full blur-[120px] pointer-events-none" />
      
      <Suspense fallback={<div className="p-8 text-center text-gray-400">{t('로딩 중...')}</div>}>
        <ShortsDashboardContent />
      </Suspense>
    </div>
  );
}

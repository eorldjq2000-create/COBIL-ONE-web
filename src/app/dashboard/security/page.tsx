"use client";

import React, { Suspense } from "react";
import MasterSecurityControlCard from "@/components/dashboard/MasterSecurityControlCard";
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useLanguage } from "@/contexts/LanguageContext";
import { ShieldCheck } from "lucide-react";

function SecurityControlContent() {
  const { t } = useLanguage();

  return (
    <div className="p-4 md:p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center gap-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 rounded-2xl shadow-sm">
        <div className="p-3 bg-amber-500/10 rounded-xl text-amber-500">
          <ShieldCheck className="w-8 h-8" />
        </div>
        <div>
          <h1 className="text-2xl font-black text-neutral-900 dark:text-white">
            {t('사장님(Master) 대표 보안 & RBAC 통제 센터')}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            {t('전사 AI 토큰 잔여량 모니터링, 직원 세부 접근 권한 1클릭 통제 및 결재 승인 관리 센터입니다.')}
          </p>
        </div>
      </div>

      <MasterSecurityControlCard />
    </div>
  );
}

export default function DashboardSecurityPage() {
  const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="core">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">{t('로딩 중...')}</div>}>
        <SecurityControlContent />
      </Suspense>
    </SubscriptionGuard>
  );
}

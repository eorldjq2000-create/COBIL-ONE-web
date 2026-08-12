"use client";

import React, { Suspense } from "react";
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
            {t('보안 & 권한 통제 센터')}
          </h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-1">
            {t('직급별 쓰기 권한 설정은 [인사/조직] ➔ [직원 관리] 메뉴에서 관리하세요.')}
          </p>
        </div>
      </div>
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

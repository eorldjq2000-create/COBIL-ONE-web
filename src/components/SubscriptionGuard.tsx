"use client";

import { useAuth } from "@/contexts/AuthContext";
import { useEffect, useState } from "react";
import { AlertCircle, Send } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { isBillingAdmin } from "@/components/billing/billingAccessGuard";
import { toast } from "sonner";
import { useModuleGuard } from "@/hooks/useModuleGuard";
import ModuleUsageConfirmModal from "@/components/subscription/ModuleUsageConfirmModal";
import ModuleNotAssigned from "@/components/subscription/ModuleNotAssigned";
import { checkModuleAccess } from "@/hooks/sidebar/hasModuleForUser";
import type { ModuleId } from "@/lib/subscription/moduleCatalog";
import { type FeatureKey, modulesForFeature } from "@/lib/subscription/featureAccess";

type SubscriptionGuardBaseProps = {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  errorCode?: string | null;
};

export type SubscriptionGuardProps = SubscriptionGuardBaseProps & (
  | { moduleId: ModuleId; feature?: never }
  | { feature: FeatureKey; moduleId?: never }
);

export default function SubscriptionGuard(props: SubscriptionGuardProps) {
  const { children, moduleId, feature, fallback, errorCode } = props;
  const { t, lang } = useLanguage();
  const { appUser, loading } = useAuth();
  const [apiErrorCode, setApiErrorCode] = useState<string | null>(errorCode || null);

  const candidateModules: readonly ModuleId[] = feature
    ? modulesForFeature(feature)
    : (moduleId ? [moduleId] : []);

  const firstAllowedModule = candidateModules.find(m => checkModuleAccess(appUser, m).allowed);
  const targetModule: ModuleId = firstAllowedModule || candidateModules[0] || 'core';

  const canManageBilling = isBillingAdmin(appUser);
  const userRole = (appUser?.role || '').toLowerCase();
  const userRank = (appUser?.rank || '').toUpperCase();
  const hasConfirmPermission = isBillingAdmin(appUser) ||
    userRole === 'admin' ||
    userRole === 'master' ||
    ['대표', '대표이사', '이사', 'CEO', 'MASTER'].includes(userRank);

  const [sessionDismissed, setSessionDismissed] = useState(false);
  const { showWarning, confirmUsage, cancelUsage, checkGuard } = useModuleGuard(targetModule);

  useEffect(() => {
    setApiErrorCode(errorCode || null);
  }, [errorCode]);

  useEffect(() => {
    const handleNotAssigned = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      if (!detail?.moduleId || candidateModules.includes(detail.moduleId)) {
        setApiErrorCode('MODULE_NOT_ASSIGNED');
      }
    };
    window.addEventListener('cobil:module_not_assigned', handleNotAssigned);
    return () => window.removeEventListener('cobil:module_not_assigned', handleNotAssigned);
  }, [candidateModules]);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const key = `module_confirm_dismissed_${targetModule}`;
      if (sessionStorage.getItem(key) === 'true') {
        setSessionDismissed(true);
      }
    }
  }, [targetModule]);

  useEffect(() => {
    if (!loading && appUser && hasConfirmPermission && !sessionDismissed) {
      checkGuard();
    }
  }, [loading, appUser, hasConfirmPermission, sessionDismissed, targetModule]);

  const handleConfirm = async () => {
    await confirmUsage();
  };

  const handleDismiss = () => {
    cancelUsage();
    setSessionDismissed(true);
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(`module_confirm_dismissed_${targetModule}`, 'true');
    }
  };

  const getModuleName = (id: string) => {
    const names: Record<string, string> = {
      finance: '스마트 회계 & 세무',
      sales: '영업 & 구매 사이클',
      production: 'MES 생산 & 다단계 BOM',
      hr: '인사 & 급여',
      approval: '전자결재 & 통제',
      scm: '스마트 SCM & 물류',
      qms: '스마트 QMS & 품질관리',
      core: '기본 플랫폼'
    };
    return names[id] || id;
  };

  const handleRequestToAdmin = () => {
    toast.success(t('대표자(관리자) 계정에서 모듈을 추가 결제한 후 이용해 주세요.'));
  };

  if (loading && !appUser) {
    return (
      <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6 animate-pulse">
        <div className="h-16 bg-neutral-200 dark:bg-neutral-800 rounded-xl" />
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
          <div className="md:col-span-8 h-[280px] bg-neutral-200 dark:bg-neutral-800 rounded-3xl" />
          <div className="md:col-span-4 h-[280px] bg-neutral-200 dark:bg-neutral-800 rounded-3xl" />
          <div className="md:col-span-12 h-64 bg-neutral-200 dark:bg-neutral-800 rounded-3xl" />
        </div>
      </div>
    );
  }

  const accessResult = candidateModules.length > 0
    ? checkModuleAccess(appUser, targetModule)
    : { allowed: true as const };

  const isNotAssigned = apiErrorCode === 'MODULE_NOT_ASSIGNED' ||
    (!accessResult.allowed && accessResult.reason === 'MODULE_NOT_ASSIGNED');

  if (isNotAssigned) {
    if (fallback) return <>{fallback}</>;
    return <ModuleNotAssigned moduleName={getModuleName(targetModule)} moduleId={targetModule} />;
  }

  if (!accessResult.allowed) {
    if (fallback) return <>{fallback}</>;
    return (
      <div className="flex flex-col items-center justify-center p-8 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl max-w-lg mx-auto mt-12 text-center shadow-sm space-y-4">
        <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 rounded-2xl flex items-center justify-center text-blue-600">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold">{t('프리미엄 모듈 구독 필요')}</h2>
        <p className="text-neutral-500 dark:text-neutral-400 leading-relaxed text-sm">
          {t('이 메뉴는')} <strong className="text-blue-600 dark:text-blue-400">[{getModuleName(targetModule)}]</strong> {t('모듈을 구독 중인 기업만 이용하실 수 있습니다.')}<br/>
          {t('대표자(관리자) 계정에서 모듈을 추가 결제한 후 이용해 주세요.')}
        </p>
        <div className="pt-2">
          {canManageBilling ? (
            <Link 
              href={`/${lang}/settings/billing`} 
              className="px-6 py-2.5 bg-blue-600 text-white font-medium rounded-xl hover:bg-blue-700 transition-colors shadow-sm inline-block"
            >
              {t('모듈 추가 구독하기')}
            </Link>
          ) : (
            <button
              type="button"
              onClick={handleRequestToAdmin}
              className="px-6 py-2.5 bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 text-white font-medium rounded-xl transition-colors shadow-sm inline-flex items-center gap-2"
            >
              <Send className="w-4 h-4" />
              <span>{t('대표이사(관리자)에게 기능 요청하기')}</span>
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {children}
      {hasConfirmPermission && !sessionDismissed && showWarning && (
        <ModuleUsageConfirmModal
          isOpen={showWarning}
          moduleName={getModuleName(targetModule)}
          onConfirm={handleConfirm}
          onClose={handleDismiss}
        />
      )}
    </>
  );
}

export { SubscriptionGuard };

"use client";

import React from 'react';
import Link from 'next/link';
import { Lock } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { isBillingAdmin } from '@/components/billing/billingAccessGuard';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { catalogText } from '@/lib/subscription/catalogText';
import { getCatalogModule, type BaseModuleId, type ModuleId } from '@/lib/subscription/moduleCatalog';
import { SALES_MODULE_W4 } from '@/lib/subscription/moduleLinks';
import { type FeatureKey, modulesForFeature } from '@/lib/subscription/featureAccess';

type BaseProps = { children: React.ReactNode; fallback?: React.ReactNode; errorCode?: string | null };
export type SubscriptionGuardProps = BaseProps & ({ moduleId: ModuleId; feature?: never } | { feature: FeatureKey; moduleId?: never });

export default function SubscriptionGuard({ children, moduleId, feature, fallback, errorCode }: SubscriptionGuardProps) {
  const { appUser, loading } = useAuth();
  const { t, lang } = useLanguage();
  const { modules: w4, modulesReady } = useFeatureFlags();
  const modules = feature ? modulesForFeature(feature) : moduleId ? [moduleId] : [];
  const fromW4 = (id: string) => modulesReady && id in SALES_MODULE_W4;
  const w4On = (id: string) => SALES_MODULE_W4[id as BaseModuleId].every((w) => w4[w] === true);

  const now = Date.now();
  const subscribed = modules.some((id) => {
    if (fromW4(id)) return w4On(id);
    const module = appUser?.activeModules?.[id];
    if (!module || !['ACTIVE', 'TRIAL'].includes(module.status)) return false;
    if (module.expiresAt && !(new Date(module.expiresAt).getTime() > now)) return false;
    return ['ACTIVE', 'TRIAL'].includes(appUser?.subscriptionStatus ?? '');
  });
  const assigned = modules.some((id) => {
    if (fromW4(id)) return !Array.isArray(appUser?.moduleAccess) || (appUser.moduleAccess as readonly string[]).includes(id);
    const module = appUser?.activeModules?.[id];
    return module && ['ACTIVE', 'TRIAL'].includes(module.status) &&
      (!Array.isArray(appUser?.moduleAccess) || (appUser.moduleAccess as readonly string[]).includes(id));
  });

  if (loading) return <p role="status" className="p-6">{t('auth.loading')}</p>;
  const canEnter = Boolean(appUser && !appUser.is_blocked && subscribed && assigned && !errorCode);
  if (canEnter) return <>{children}</>;
  if (fallback) return <>{fallback}</>;
  const notAssigned = errorCode === 'MODULE_NOT_ASSIGNED' || (subscribed && !assigned);

  if (!notAssigned && modules.some(fromW4)) {
    const locked = modules.find((id) => fromW4(id) && !w4On(id)) ?? modules[0];
    const m = getCatalogModule(locked);
    const modName = m ? catalogText(t, m.nameKey, m.name) : locked;
    return (
      <section data-testid="module-locked" role="status" className="max-w-lg mx-auto m-6 rounded-xl border p-6 text-center space-y-4">
        <Lock aria-hidden="true" className="mx-auto h-8 w-8 text-neutral-500" />
        <h2 className="text-xl font-bold text-balance">{t('이 기능은 {module} 모듈에 포함돼요').replace('{module}', modName)}</h2>
        <p>{m ? catalogText(t, m.descKey, m.desc) : ''}</p>
        {!isLocalInstallMode() && isBillingAdmin(appUser) && <Link href={`/${lang === 'JP' ? 'ja' : lang.toLowerCase()}/settings/billing`} className="inline-block rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2">{t('모듈 보기')}</Link>}
      </section>
    );
  }

  return (
    <section className="max-w-lg mx-auto m-6 rounded-xl border p-6 text-center space-y-4" role="status">
      <h2 className="text-xl font-bold text-balance">{notAssigned ? t('auth.moduleNotAssigned') : t('auth.subscriptionRequired')}</h2>
      <p>{t('auth.subscriptionHelp')}</p>
      {!isLocalInstallMode() && isBillingAdmin(appUser) && <Link href={`/${lang === 'JP' ? 'ja' : lang.toLowerCase()}/settings/billing`} className="inline-block rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2">{t('auth.manageSubscription')}</Link>}
    </section>
  );
}
export { SubscriptionGuard };

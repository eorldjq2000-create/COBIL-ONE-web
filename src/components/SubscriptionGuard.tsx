"use client";

import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { isBillingAdmin } from '@/components/billing/billingAccessGuard';
import type { ModuleId } from '@/lib/subscription/moduleCatalog';
import { type FeatureKey, modulesForFeature } from '@/lib/subscription/featureAccess';

type BaseProps = { children: React.ReactNode; fallback?: React.ReactNode; errorCode?: string | null };
export type SubscriptionGuardProps = BaseProps & (
  | { moduleId: ModuleId; feature?: never }
  | { feature: FeatureKey; moduleId?: never }
);

export default function SubscriptionGuard({ children, moduleId, feature, fallback, errorCode }: SubscriptionGuardProps) {
  const { appUser, loading } = useAuth();
  const { t, lang } = useLanguage();
  const modules = feature ? modulesForFeature(feature) : moduleId ? [moduleId] : [];
  const now = Date.now();
  const subscribed = modules.some(id => {
    const module = appUser?.activeModules?.[id];
    if (!module || !['ACTIVE', 'TRIAL'].includes(module.status)) return false;
    if (module.expiresAt && !(new Date(module.expiresAt).getTime() > now)) return false;
    return ['ACTIVE', 'TRIAL'].includes(appUser?.subscriptionStatus ?? '');
  });
  const assigned = modules.some(id => {
    const module = appUser?.activeModules?.[id];
    return module && ['ACTIVE', 'TRIAL'].includes(module.status) &&
      (!Array.isArray(appUser?.moduleAccess) || (appUser.moduleAccess as readonly string[]).includes(id));
  });
  if (loading) return <p role="status" className="p-6">{t('auth.loading')}</p>;
  const canEnter = Boolean(appUser && !appUser.is_blocked && subscribed && assigned && !errorCode);
  if (canEnter) return <>{children}</>;
  if (fallback) return <>{fallback}</>;
  const notAssigned = errorCode === 'MODULE_NOT_ASSIGNED' || (subscribed && !assigned);
  return <section className="max-w-lg mx-auto m-6 rounded-xl border p-6 text-center space-y-4" role="status">
    <h2 className="text-xl font-bold text-balance">{notAssigned ? t('auth.moduleNotAssigned') : t('auth.subscriptionRequired')}</h2>
    <p>{t('auth.subscriptionHelp')}</p>
    {isBillingAdmin(appUser) && <Link href={`/${lang === 'JP' ? 'ja' : lang.toLowerCase()}/settings/billing`}
      className="inline-block rounded bg-blue-600 p-3 text-white hover:bg-blue-700 focus-visible:ring-2">
      {t('auth.manageSubscription')}
    </Link>}
  </section>;
}
export { SubscriptionGuard };

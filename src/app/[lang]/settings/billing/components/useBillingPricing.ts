import { useEffect, useMemo, useState } from 'react';
import { isAddonModule, isPurchasable, isRequiredModule } from '@/lib/subscription/moduleCatalog';
import { v2Fetch } from '@/lib/v2/client';
import {
  AiPricingConfig,
  BillingModule,
  DEFAULT_AI_PRICING_CONFIG,
  DEFAULT_ALL_MODULES,
  DEFAULT_MODULES,
  getConfiguredAllModules,
  getConfiguredModules,
} from './billingData';

export function useBillingPricing(appUser: any, isAutoScrapingReady: boolean) {
  const [configuredModules] = useState<BillingModule[]>(() =>
    getConfiguredModules(null, isAutoScrapingReady)
  );
  const [allConfiguredModules] = useState<BillingModule[]>(() =>
    getConfiguredAllModules(null, isAutoScrapingReady)
  );
  const [aiPricingConfig] = useState<AiPricingConfig>(DEFAULT_AI_PRICING_CONFIG);
  const [selectedModules, setSelectedModules] = useState<Record<string, any>>({});
  const [serverRights, setServerRights] = useState<any>(null);

  const serviceCredits = appUser?.serviceCredits ?? 0;

  const trialDaysLeft = useMemo(() => {
    const endVal = appUser?.subscription_end_date || serverRights?.subscription?.ends_on;
    if (!endVal) return 14;
    try {
      const expireDate = typeof endVal === 'string'
        ? new Date(endVal)
        : endVal.toDate
          ? endVal.toDate()
          : new Date(endVal.seconds ? endVal.seconds * 1000 : endVal);
      if (isNaN(expireDate.getTime())) return 14;
      return Math.max(0, Math.ceil((expireDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)));
    } catch {
      return 14;
    }
  }, [appUser?.subscription_end_date, serverRights?.subscription?.ends_on]);

  useEffect(() => {
    let active = true;
    v2Fetch<any>('/api/v2/billing/rights')
      .then((data) => {
        if (active && data) setServerRights(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const activeModules = useMemo(() => {
    return serverRights?.modules || appUser?.activeModules;
  }, [serverRights?.modules, appUser?.activeModules]);

  const modules = useMemo(() => {
    return configuredModules
      .filter((m) => !isAddonModule(m.id))
      .filter((m) => isPurchasable(m.id, activeModules));
  }, [configuredModules, activeModules]);

  const allModules = useMemo(() => {
    return allConfiguredModules;
  }, [allConfiguredModules]);

  useEffect(() => {
    if (!activeModules) return;
    const currentSelection: Record<string, any> = { core: true };
    Object.entries(activeModules).forEach(([moduleId, moduleState]: [string, any]) => {
      const status = typeof moduleState === 'string' ? moduleState : moduleState?.status;
      if (status === 'ACTIVE') {
        currentSelection[moduleId] = moduleState?.qty ?? true;
      }
    });
    setSelectedModules(currentSelection);
  }, [activeModules]);

  const toggleModule = (moduleId: string, qty?: number) => {
    if (isRequiredModule(moduleId)) return;
    setSelectedModules((previous) => {
      if (qty !== undefined) {
        return { ...previous, [moduleId]: qty };
      }
      return { ...previous, [moduleId]: !previous[moduleId] };
    });
  };

  return {
    aiPricingConfig,
    modules,
    allModules,
    selectedModules,
    serviceCredits,
    toggleModule,
    trialDaysLeft,
    serverRights,
  };
}

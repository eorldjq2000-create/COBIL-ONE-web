import { useEffect, useMemo, useState } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { isAddonModule, isPurchasable, isRequiredModule } from '@/lib/subscription/moduleCatalog'
import {
  AiPricingConfig,
  BillingModule,
  DEFAULT_AI_PRICING_CONFIG,
  DEFAULT_ALL_MODULES,
  DEFAULT_MODULES,
  getConfiguredAllModules,
  getConfiguredModules,
} from './billingData'

export function useBillingPricing(appUser: any, isAutoScrapingReady: boolean) {
  const [configuredModules, setConfiguredModules] = useState<BillingModule[]>(DEFAULT_MODULES)
  const [allConfiguredModules, setAllConfiguredModules] = useState<BillingModule[]>(DEFAULT_ALL_MODULES)
  const [aiPricingConfig, setAiPricingConfig] = useState<AiPricingConfig>(DEFAULT_AI_PRICING_CONFIG)
  const [selectedModules, setSelectedModules] = useState<Record<string, any>>({})
  const serviceCredits = appUser?.serviceCredits ?? 0
  const trialDaysLeft = useMemo(() => {
    if (!appUser?.subscription_end_date) return 14
    const subscriptionEndDate = appUser.subscription_end_date
    const expireDate = subscriptionEndDate.toDate
      ? subscriptionEndDate.toDate()
      : new Date(subscriptionEndDate.seconds ? subscriptionEndDate.seconds * 1000 : subscriptionEndDate)
    return Math.max(0, Math.ceil((expireDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)))
  }, [appUser?.subscription_end_date])

  useEffect(() => onSnapshot(doc(db, 'SystemConfig', 'Pricing'), snapshot => {
    if (!snapshot.exists()) return
    const pricing = snapshot.data()
    setConfiguredModules(getConfiguredModules(pricing, isAutoScrapingReady))
    setAllConfiguredModules(getConfiguredAllModules(pricing, isAutoScrapingReady))
    setAiPricingConfig({
      pricePerToken: pricing.pricePerToken ?? 1.5,
      discountToken1k: pricing.discountToken1k ?? 10,
      discountToken3k: pricing.discountToken3k ?? 20,
      discountToken5k: pricing.discountToken5k ?? 30,
    })
  }), [isAutoScrapingReady])

  const modules = useMemo(() => {
    return configuredModules
      .filter(m => !isAddonModule(m.id))
      .filter(m => isPurchasable(m.id, appUser?.activeModules))
  }, [configuredModules, appUser?.activeModules])

  const allModules = useMemo(() => {
    return allConfiguredModules
  }, [allConfiguredModules])

  useEffect(() => {
    if (!appUser?.activeModules) return
    const currentSelection: Record<string, any> = { core: true }
    Object.entries(appUser.activeModules).forEach(([moduleId, moduleState]: [string, any]) => {
      if (moduleState?.status === 'ACTIVE') {
        currentSelection[moduleId] = moduleState?.qty ?? true
      }
    })
    setSelectedModules(currentSelection)
  }, [appUser])

  const toggleModule = (moduleId: string, qty?: number) => {
    if (isRequiredModule(moduleId)) return
    setSelectedModules(previous => {
      if (qty !== undefined) {
        return { ...previous, [moduleId]: qty }
      }
      return { ...previous, [moduleId]: !previous[moduleId] }
    })
  }

  return {
    aiPricingConfig,
    modules,
    allModules,
    selectedModules,
    serviceCredits,
    toggleModule,
    trialDaysLeft,
  }
}

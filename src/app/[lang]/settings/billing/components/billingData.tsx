import type { ReactNode } from 'react'
import { Box, Calculator, CreditCard, FileText, Truck, Users } from 'lucide-react'
import { computeSubscriptionTotal } from '@/lib/billing/subscriptionPricing'
import { ALL_CATALOG_ITEMS, MODULE_CATALOG, isAddonModule } from '@/lib/subscription/moduleCatalog'
import { normalizeAndSumAddons } from '@/app/api/portone/prepare-subscription/addonNormalization'

export interface BillingModule {
  id: string
  nameKey: string
  name: string
  price: number
  required: boolean
  icon: ReactNode
  descKey: string
  desc: string
  originalPrice?: number
  discountRate?: number
}

export interface AiPricingConfig {
  pricePerToken: number
  discountToken1k: number
  discountToken3k: number
  discountToken5k: number
}

export const DEFAULT_AI_PRICING_CONFIG: AiPricingConfig = {
  pricePerToken: 1.5,
  discountToken1k: 10,
  discountToken3k: 20,
  discountToken5k: 30,
}

const MODULE_ICONS: Record<string, ReactNode> = {
  core: <Box className="w-5 h-5" />,
  scm: <Truck className="w-5 h-5" />,
  production: <Box className="w-5 h-5" />,
  sales: <CreditCard className="w-5 h-5" />,
  finance: <Calculator className="w-5 h-5" />,
  hr: <Users className="w-5 h-5" />,
  approval: <FileText className="w-5 h-5" />,
  qms: <Box className="w-5 h-5" />,
  addon_hometax: <FileText className="w-5 h-5" />,
  addon_bank: <CreditCard className="w-5 h-5" />,
}

export const DEFAULT_ALL_MODULES: BillingModule[] = ALL_CATALOG_ITEMS.map((module) => ({
  id: module.id,
  nameKey: module.nameKey,
  name: module.name,
  price: module.price,
  required: false,
  icon: MODULE_ICONS[module.id] ?? <Box className="w-5 h-5" />,
  descKey: module.descKey,
  desc: module.desc,
}))

export const DEFAULT_MODULES: BillingModule[] = MODULE_CATALOG.map((module) => ({
  id: module.id,
  nameKey: module.nameKey,
  name: module.name,
  price: module.price,
  required: false,
  icon: MODULE_ICONS[module.id] ?? <Box className="w-5 h-5" />,
  descKey: module.descKey,
  desc: module.desc,
}))

const pricingFields: Record<string, { price: string; discount: string }> = Object.fromEntries(
  ALL_CATALOG_ITEMS.map((module) => [
    module.id,
    { price: module.priceKey, discount: module.discountKey },
  ])
)

export function getConfiguredAllModules(pricing: any, isAutoScrapingReady: boolean): BillingModule[] {
  return DEFAULT_ALL_MODULES.map(module => {
    const fields = pricingFields[module.id]
    const originalPrice = pricing?.[fields?.price] ?? module.price
    const discountRate = pricing?.[fields?.discount] ?? 0
    return {
      ...module,
      originalPrice,
      discountRate,
      price: originalPrice * (1 - discountRate / 100),
      desc: module.id === 'finance' && !isAutoScrapingReady
        ? '수동 장부 및 엑셀 내역 관리 (자동 스크래핑 API 연동 대기중)'
        : module.desc,
    }
  })
}

export function getConfiguredModules(pricing: any, isAutoScrapingReady: boolean): BillingModule[] {
  return DEFAULT_MODULES.map(module => {
    const fields = pricingFields[module.id]
    const originalPrice = pricing?.[fields?.price] ?? module.price
    const discountRate = pricing?.[fields?.discount] ?? 0
    return {
      ...module,
      originalPrice,
      discountRate,
      price: originalPrice * (1 - discountRate / 100),
      desc: module.id === 'finance' && !isAutoScrapingReady
        ? '수동 장부 및 엑셀 내역 관리 (자동 스크래핑 API 연동 대기중)'
        : module.desc,
    }
  })
}

export function calculateAiTokenPrice(amount: number, config: AiPricingConfig) {
  const discountRate = amount >= 5000
    ? config.discountToken5k
    : amount >= 3000
      ? config.discountToken3k
      : amount >= 1000
        ? config.discountToken1k
        : 0
  const originalPrice = amount * config.pricePerToken
  return { originalPrice, finalPrice: Math.floor(originalPrice * (1 - discountRate / 100)), discountRate }
}

export function calculateSubscriptionTotal(
  modules: BillingModule[],
  selectedModules: Record<string, any>,
  serviceCredits: number,
  extraAmount: number = 0,
  activeModules?: Record<string, any>,
  addonQuantities?: Record<string, any>,
  pricingConfig?: Record<string, any>
) {
  const { addonAmount } = normalizeAndSumAddons({
    selectedModules,
    addonQuantities,
    activeModules,
    pricingConfig,
  });
  const baseModules = modules.filter((m) => !isAddonModule(m.id));
  return computeSubscriptionTotal(baseModules, selectedModules, serviceCredits, undefined, extraAmount + addonAmount);
}


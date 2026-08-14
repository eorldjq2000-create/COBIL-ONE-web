import type { ReactNode } from 'react'
import { Box, Calculator, CreditCard, FileText, Truck, Users } from 'lucide-react'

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

export const DEFAULT_MODULES: BillingModule[] = [
  { id: 'core', nameKey: 'mod.core', name: '기본 플랫폼 (필수)', price: 10000, required: true, icon: <Box className="w-5 h-5" />, descKey: 'mod.core.desc', desc: '창고, 재고 입출고, 사내 캘린더, 사내톡' },
  { id: 'scm', nameKey: 'mod.scm', name: '스마트 SCM & 물류', price: 20000, required: false, icon: <Truck className="w-5 h-5" />, descKey: 'mod.scm.desc', desc: 'B2B 숏츠형 물류 뷰어, 수불 관리, 타임라인' },
  { id: 'production', nameKey: 'mod.production', name: 'MES 생산 & 다단계 BOM', price: 25000, required: false, icon: <Box className="w-5 h-5" />, descKey: 'mod.production.desc', desc: 'BOM 등록, 백플러시 자동 역산' },
  { id: 'sales', nameKey: 'mod.sales', name: '영업 & 구매 사이클', price: 20000, required: false, icon: <CreditCard className="w-5 h-5" />, descKey: 'mod.sales.desc', desc: '견적-주문-출하 연계, 단가표, 포털' },
  { id: 'finance', nameKey: 'mod.finance', name: '스마트 회계 & 세무', price: 30000, required: false, icon: <Calculator className="w-5 h-5" />, descKey: 'mod.finance.desc', desc: '자동 전표, 통장 스크래핑, 세금계산서' },
  { id: 'hr', nameKey: 'mod.hr', name: '인사 & 급여', price: 20000, required: false, icon: <Users className="w-5 h-5" />, descKey: 'mod.hr.desc', desc: '스마트 근태, 각종 수당 계산, 급여 명세서' },
  { id: 'approval', nameKey: 'mod.approval', name: '전자결재 & 통제', price: 15000, required: false, icon: <FileText className="w-5 h-5" />, descKey: 'mod.approval.desc', desc: '결재 문서 빌더, 전표 자동 반영' },
]

const pricingFields: Record<string, { price: string; discount: string }> = {
  core: { price: 'priceCore', discount: 'discountCore' },
  scm: { price: 'priceScm', discount: 'discountScm' },
  production: { price: 'priceProduction', discount: 'discountProduction' },
  sales: { price: 'priceSales', discount: 'discountSales' },
  finance: { price: 'priceFinance', discount: 'discountFinance' },
  hr: { price: 'priceHr', discount: 'discountHr' },
  approval: { price: 'priceApproval', discount: 'discountApproval' },
}

export function getConfiguredModules(pricing: any, isAutoScrapingReady: boolean): BillingModule[] {
  return DEFAULT_MODULES.map(module => {
    const fields = pricingFields[module.id]
    const originalPrice = pricing[fields.price] ?? module.price
    const discountRate = pricing[fields.discount] ?? 0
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

export function calculateSubscriptionTotal(modules: BillingModule[], selectedModules: Record<string, boolean>, serviceCredits: number) {
  let basePrice = 0
  let optionalCount = 0
  modules.forEach(module => {
    if (!selectedModules[module.id]) return
    basePrice += module.price
    if (!module.required) optionalCount++
  })
  const discountRate = optionalCount >= 6 ? 0.25 : optionalCount >= 3 ? 0.1 : 0
  const discountAmount = Math.floor(basePrice * discountRate)
  const discountedPrice = basePrice - discountAmount
  const appliedCredits = Math.min(serviceCredits, discountedPrice)
  return {
    appliedCredits,
    basePrice,
    discountAmount,
    discountRate,
    finalPrice: discountedPrice - appliedCredits,
  }
}

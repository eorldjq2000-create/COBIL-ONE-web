"use client"

import { useState } from 'react'
import { toast } from 'sonner'
import { useAuth } from '@/contexts/AuthContext'
import { useFeatureFlags } from '@/contexts/FeatureFlagContext'
import { useLanguage } from '@/contexts/LanguageContext'
import { useApiClient } from '@/lib/apiClient'
import { BillingOverview } from './components/BillingOverview'
import { BillingSummaryCard } from './components/BillingSummaryCard'
import { calculateAiTokenPrice, calculateSubscriptionTotal } from './components/billingData'
import { ModuleSelectionAndTokenPurchase } from './components/ModuleSelectionAndTokenPurchase'
import { useBillingPaymentActions } from './components/useBillingPaymentActions'
import { useBillingPricing } from './components/useBillingPricing'

export default function BillingSettingsPage() {
  const { t, formatCurrency } = useLanguage()
  const apiFetch = useApiClient()
  const { isAutoScrapingReady } = useFeatureFlags()
  const { appUser } = useAuth()
  const {
    aiPricingConfig,
    modules,
    selectedModules,
    serviceCredits,
    toggleModule,
    trialDaysLeft,
  } = useBillingPricing(appUser, isAutoScrapingReady)
  const [aiTokenAmount, setAiTokenAmount] = useState(100)
  const [isChargingTokens, setIsChargingTokens] = useState(false)
  const [agreePenalty, setAgreePenalty] = useState(false)
  const subscriptionTotal = calculateSubscriptionTotal(modules, selectedModules, serviceCredits)
  const aiTokenPrice = calculateAiTokenPrice(aiTokenAmount, aiPricingConfig)
  const { handleChargeTokens, handleSubscribe } = useBillingPaymentActions({
    agreePenalty,
    aiPricingConfig,
    apiFetch,
    appUser,
    selectedModules,
    setAiTokenAmount,
    setIsChargingTokens,
    subscriptionTotal,
    t,
  })
  const handleAiTokenAmountBlur = () => {
    if (aiTokenAmount >= 100) return
    setAiTokenAmount(100)
    toast.info(t('최소 충전 수량은 100개입니다.'))
  }

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto">
      <h1 className="text-3xl font-black mb-2">{t('구독 및 빌링 설정')}</h1>
      <BillingOverview
        appUser={appUser}
        formatCurrency={formatCurrency}
        selectedModuleCount={Object.values(selectedModules).filter(Boolean).length}
        serviceCredits={serviceCredits}
        t={t}
        trialDaysLeft={trialDaysLeft}
      />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <ModuleSelectionAndTokenPurchase
          aiTokenAmount={aiTokenAmount}
          aiTokenPrice={aiTokenPrice}
          formatCurrency={formatCurrency}
          modules={modules}
          onAiTokenAmountBlur={handleAiTokenAmountBlur}
          onAiTokenAmountChange={setAiTokenAmount}
          onToggleModule={toggleModule}
          pricePerToken={aiPricingConfig.pricePerToken}
          selectedModules={selectedModules}
          t={t}
        />
        <BillingSummaryCard
          agreePenalty={agreePenalty}
          aiTokenAmount={aiTokenAmount}
          appliedCredits={subscriptionTotal.appliedCredits}
          basePrice={subscriptionTotal.basePrice}
          discountAmount={subscriptionTotal.discountAmount}
          discountRate={subscriptionTotal.discountRate}
          finalPrice={subscriptionTotal.finalPrice}
          formatCurrency={formatCurrency}
          isChargingTokens={isChargingTokens}
          onAgreePenaltyChange={setAgreePenalty}
          onChargeTokens={() => handleChargeTokens(aiTokenAmount)}
          onSubscribe={handleSubscribe}
          serviceCredits={serviceCredits}
          t={t}
        />
      </div>
    </div>
  )
}

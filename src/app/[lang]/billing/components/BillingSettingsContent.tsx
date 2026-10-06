"use client";

import React, { useState } from 'react';
import { Check } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { BillingOverview } from '../../settings/billing/components/BillingOverview';
import { calculateSubscriptionTotal } from '../../settings/billing/components/billingData';
import { useBillingPaymentActions } from '../../settings/billing/components/useBillingPaymentActions';
import { useBillingPricing } from '../../settings/billing/components/useBillingPricing';
import { AiTokenPackageSelection } from './AiTokenPackageSelection';
import { PackageBillingSummary } from './PackageBillingSummary';
import { useAiTokenPackages } from './useAiTokenPackages';
import { usePackageTokenPayment } from './usePackageTokenPayment';

import { isBillingAdmin } from '@/components/billing/billingAccessGuard';
import BillingAccessRestrictedView from '@/components/billing/BillingAccessRestrictedView';
import { CheckoutConsent } from '@/components/billing/CheckoutConsentBox';

export default function BillingSettingsContent() {
  const { t, formatCurrency } = useLanguage();
  const apiFetch = useApiClient();
  const { isAutoScrapingReady } = useFeatureFlags();
  const { appUser } = useAuth();

  if (!isBillingAdmin(appUser)) {
    return <BillingAccessRestrictedView />;
  }
  const {
    aiPricingConfig,
    modules,
    selectedModules,
    serviceCredits,
    toggleModule,
    trialDaysLeft,
  } = useBillingPricing(appUser, isAutoScrapingReady);
  const aiTokenPackages = useAiTokenPackages();
  const [selectedAiTokenPkg, setSelectedAiTokenPkg] = useState<string | null>(null);
  const [isChargingTokens, setIsChargingTokens] = useState(false);
  const [consent, setConsent] = useState<CheckoutConsent>({ agreed: false, buyer: { is_business: false } });
  const [unusedAiTokenAmount, setUnusedAiTokenAmount] = useState(100);
  const subscriptionTotal = calculateSubscriptionTotal(modules, selectedModules, serviceCredits);
  const selectedPackage = aiTokenPackages.find(packageOption => packageOption.id === selectedAiTokenPkg);
  const { handleSubscribe } = useBillingPaymentActions({
    agreePenalty: consent,
    aiPricingConfig,
    apiFetch,
    appUser,
    selectedModules,
    setAiTokenAmount: setUnusedAiTokenAmount,
    setIsChargingTokens,
    subscriptionTotal,
    t,
  });
  const handleChargeTokens = usePackageTokenPayment({
    apiFetch,
    appUser,
    selectedPackage,
    setIsChargingTokens,
    t,
  });

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto">
      <h1 className="text-3xl font-black mb-2">{t('구독 및 빌링 설정')}</h1>
      <BillingOverview appUser={appUser} formatCurrency={formatCurrency} selectedModuleCount={Object.values(selectedModules).filter(Boolean).length} serviceCredits={serviceCredits} t={t} trialDaysLeft={trialDaysLeft} />
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-xl font-bold mb-4">{t('선택 가능한 ERP 모듈')}</h2>
          {modules.map(module => {
            const isSelected = selectedModules[module.id];
            return (
              <div
                key={module.id}
                onClick={() => toggleModule(module.id)}
                className={`p-5 border-2 rounded-2xl transition-all flex items-start gap-4 ${module.required ? 'opacity-90 bg-neutral-50 dark:bg-neutral-900/50 cursor-default' : 'cursor-pointer hover:border-blue-400'} ${isSelected ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10 shadow-sm' : 'border-neutral-200 dark:border-neutral-800'}`}
              >
                <div className={`mt-1 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors ${isSelected ? 'bg-blue-600 border-blue-600 text-white shadow-sm' : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900'}`}>
                  {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                </div>
                <div className="flex-1">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-1 gap-2">
                    <div className="flex items-center gap-2">
                      <div className="text-blue-600 dark:text-blue-400">{module.icon}</div>
                      <h3 className="font-bold text-lg">{module.nameKey && t(module.nameKey) !== module.nameKey ? t(module.nameKey) : t(module.name)}</h3>
                      {isSelected && <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-md text-xs font-bold">✓ {t('선택됨')}</span>}
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      {(module.discountRate || 0) > 0 && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-red-500 bg-red-50 dark:bg-red-900/20 px-2 py-0.5 rounded-full">{module.discountRate}{t('% 할인')}</span>
                          <span className="text-sm text-neutral-400 line-through">{module.originalPrice ? formatCurrency(module.originalPrice) : ''}</span>
                        </div>
                      )}
                      <span className="font-bold text-lg whitespace-nowrap">{formatCurrency(module.price)}<span className="text-sm text-neutral-500 font-normal">{t('/월')}</span></span>
                    </div>
                  </div>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">{module.descKey && t(module.descKey) !== module.descKey ? t(module.descKey) : t(module.desc)}</p>
                </div>
              </div>
            );
          })}
          <AiTokenPackageSelection packages={aiTokenPackages} selectedPackageId={selectedAiTokenPkg} onSelectPackage={setSelectedAiTokenPkg} formatCurrency={formatCurrency} t={t} />
        </div>
        <PackageBillingSummary agreePenalty={consent} appliedCredits={subscriptionTotal.appliedCredits} basePrice={subscriptionTotal.basePrice} discountAmount={subscriptionTotal.discountAmount} discountRate={subscriptionTotal.discountRate} finalPrice={subscriptionTotal.finalPrice} invalid={subscriptionTotal.invalid} isChargingTokens={isChargingTokens} onAgreePenaltyChange={setConsent} onChargeTokens={handleChargeTokens} onSubscribe={handleSubscribe} selectedPackage={selectedPackage} serviceCredits={serviceCredits} formatCurrency={formatCurrency} t={t} userRole={appUser?.role} />
      </div>
    </div>
  );
}

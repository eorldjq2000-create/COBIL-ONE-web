"use client";

import React, { useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { isBillingAdmin } from '@/components/billing/billingAccessGuard';
import BillingAccessRestrictedView from '@/components/billing/BillingAccessRestrictedView';
import { BillingOverview } from './BillingOverview';
import { calculateAiTokenPrice, calculateSubscriptionTotal } from './billingData';
import { useBillingPaymentActions } from './useBillingPaymentActions';
import { useBillingPricing } from './useBillingPricing';
import { SubscriptionModuleTab } from './tabs/SubscriptionModuleTab';
import { AiTokenPurchaseTab } from './tabs/AiTokenPurchaseTab';
import { BillingHistoryTab } from './tabs/BillingHistoryTab';
import { Layers, Zap, FileText } from 'lucide-react';

export default function BillingPageContent() {
  const { t, formatCurrency } = useLanguage();
  const apiFetch = useApiClient();
  const { isAutoScrapingReady } = useFeatureFlags();
  const { appUser } = useAuth();

  // 최고 관리자(MASTER) 권한 검증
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

  const [activeTab, setActiveTab] = useState<'subscription' | 'ai-tokens' | 'history'>('subscription');
  const [aiTokenAmount, setAiTokenAmount] = useState(100);
  const [isChargingTokens, setIsChargingTokens] = useState(false);
  const [agreePenalty, setAgreePenalty] = useState(false);

  const subscriptionTotal = calculateSubscriptionTotal(modules, selectedModules, serviceCredits);
  const aiTokenPrice = calculateAiTokenPrice(aiTokenAmount, aiPricingConfig);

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
  });

  const handleAiTokenAmountBlur = () => {
    if (aiTokenAmount >= 100) return;
    setAiTokenAmount(100);
    toast.info(t('최소 충전 수량은 100개입니다.'));
  };

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-300">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-900 dark:text-white">
            {t('구독 및 빌링 설정')}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {t('전사 ERP 구독 플랜, 추가 모듈 및 AI 토큰을 관리합니다.')}
          </p>
        </div>
      </div>

      {/* 요약 카드 */}
      <BillingOverview
        appUser={appUser}
        formatCurrency={formatCurrency}
        selectedModuleCount={Object.values(selectedModules).filter(Boolean).length}
        serviceCredits={serviceCredits}
        t={t}
        trialDaysLeft={trialDaysLeft}
      />

      {/* 3대 탭 네비게이터 */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-1">
        <button
          type="button"
          onClick={() => setActiveTab('subscription')}
          className={`flex items-center gap-2 px-6 py-3 font-bold text-sm rounded-t-xl transition-all border-b-2 ${
            activeTab === 'subscription'
              ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-900/10'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>{t('1. 구독 플랜 & 모듈 관리')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('ai-tokens')}
          className={`flex items-center gap-2 px-6 py-3 font-bold text-sm rounded-t-xl transition-all border-b-2 ${
            activeTab === 'ai-tokens'
              ? 'border-purple-600 text-purple-600 dark:text-purple-400 bg-purple-50/50 dark:bg-purple-900/10'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
          }`}
        >
          <Zap className="w-4 h-4" />
          <span>{t('2. AI 스마트 토큰 충전')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex items-center gap-2 px-6 py-3 font-bold text-sm rounded-t-xl transition-all border-b-2 ${
            activeTab === 'history'
              ? 'border-slate-800 dark:border-white text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800/60'
              : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>{t('3. 결제 수단 & 영수증 이력')}</span>
        </button>
      </div>

      {/* 탭 내용 분기 */}
      <div className="pt-2">
        {activeTab === 'subscription' && (
          <SubscriptionModuleTab
            modules={modules}
            selectedModules={selectedModules}
            onToggleModule={toggleModule}
            subscriptionTotal={subscriptionTotal}
            serviceCredits={serviceCredits}
            agreePenalty={agreePenalty}
            onAgreePenaltyChange={setAgreePenalty}
            onSubscribe={handleSubscribe}
            formatCurrency={formatCurrency}
            t={t}
          />
        )}

        {activeTab === 'ai-tokens' && (
          <AiTokenPurchaseTab
            aiTokenAmount={aiTokenAmount}
            aiTokenPrice={aiTokenPrice}
            aiPricingConfig={aiPricingConfig}
            onAiTokenAmountChange={setAiTokenAmount}
            onAiTokenAmountBlur={handleAiTokenAmountBlur}
            onChargeTokens={() => handleChargeTokens(aiTokenAmount)}
            isChargingTokens={isChargingTokens}
            formatCurrency={formatCurrency}
            t={t}
          />
        )}

        {activeTab === 'history' && <BillingHistoryTab t={t} />}
      </div>
    </div>
  );
}

"use client";

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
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
import { Layers, Zap, FileText, KeyRound, Wrench } from 'lucide-react';
import { CheckoutConsent } from '@/components/billing/CheckoutConsentBox';
import { isLocalInstallMode } from '@/lib/local/localMode';

const TABS = [
  { id: 'subscription', icon: Layers, activeClass: 'border-blue-600 text-blue-600 dark:text-blue-400 bg-blue-50/50 dark:bg-blue-900/10' },
  { id: 'ai-tokens', icon: Zap, activeClass: 'border-purple-600 text-purple-600 dark:text-purple-400 bg-purple-50/50 dark:bg-purple-900/10' },
  { id: 'history', icon: FileText, activeClass: 'border-slate-800 dark:border-white text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800/60' },
] as const;

export default function BillingPageContent() {
  const { appUser } = useAuth();
  const { t, routeLang } = useLanguage();
  if (!isBillingAdmin(appUser)) return <BillingAccessRestrictedView />;
  if (isLocalInstallMode()) {
    return (
      <div className="p-6 md:p-10 max-w-4xl mx-auto space-y-6">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-neutral-900 p-6 space-y-4 shadow-sm">
          <div className="flex items-center gap-2 text-xl font-black text-slate-900 dark:text-white">
            <KeyRound className="w-5 h-5 text-blue-600" /><h1>{t('local.license.title')}</h1>
          </div>
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t('local.modal.codeLabel')}</p>
          <p className="text-sm text-slate-500 dark:text-slate-400">{t('local.modal.subtitle')}</p>
          <Link href={`/${routeLang}/local-tools`} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold transition-colors">
            <Wrench className="w-4 h-4" /><span>{t('local.license.localToolsLink')}</span>
          </Link>
        </div>
      </div>
    );
  }
  return <SaasBillingPageContent appUser={appUser} />;
}

function SaasBillingPageContent({ appUser }: { appUser: ReturnType<typeof useAuth>['appUser'] }) {
  const { t, formatCurrency } = useLanguage();
  const apiFetch = useApiClient();
  const { isAutoScrapingReady } = useFeatureFlags();
  const { aiPricingConfig, modules, allModules, selectedModules, serviceCredits, toggleModule, trialDaysLeft, serverRights } =
    useBillingPricing(appUser, isAutoScrapingReady);

  const [activeTab, setActiveTab] = useState<'subscription' | 'ai-tokens' | 'history'>('subscription');
  const [aiTokenAmount, setAiTokenAmount] = useState(100);
  const [isChargingTokens, setIsChargingTokens] = useState(false);
  const [consent, setConsent] = useState<CheckoutConsent>({ agreed: false, buyer: { is_business: false } });
  const [extraSeats, setExtraSeats] = useState<Record<string, number>>({});
  const [seatStatus, setSeatStatus] = useState<any>(null);

  useEffect(() => {
    let active = true;
    apiFetch('/api/company/seat-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.modules) return;
        setSeatStatus(data);
        const initSeats: Record<string, number> = {};
        for (const [m, info] of Object.entries<any>(data.modules)) {
          const unitPrice = Number(info.unitPrice || 0);
          const minReq = Math.max(0, (info.used ?? 0) - (info.included ?? 5));
          const curExtra = Number(info.extra || 0);
          const initCount = unitPrice > 0 ? Math.max(curExtra, minReq) : curExtra;
          if (initCount > 0) initSeats[m] = initCount;
        }
        setExtraSeats((prev) => (Object.keys(prev).length > 0 ? prev : initSeats));
      })
      .catch(() => {});
    return () => { active = false; };
  }, [apiFetch]);

  const seatShortfall = useMemo(() => {
    if (!seatStatus?.modules) return false;
    for (const [modId, isSel] of Object.entries(selectedModules)) {
      if (!isSel) continue;
      const info = seatStatus.modules[modId];
      if (!info) continue;
      const minReq = Math.max(0, (info.used ?? 0) - (info.included ?? 5));
      if ((extraSeats[modId] || 0) < minReq) return true;
    }
    return false;
  }, [selectedModules, extraSeats, seatStatus]);

  const totalExtraAmount = useMemo(() => {
    if (!seatStatus?.modules) return 0;
    let sum = 0;
    for (const [modId, isSel] of Object.entries(selectedModules)) {
      if (!isSel) continue;
      const count = extraSeats[modId] || 0;
      const unitPrice = Number(seatStatus.modules[modId]?.unitPrice || 0);
      if (count > 0 && unitPrice > 0) sum += count * unitPrice;
    }
    return sum;
  }, [selectedModules, extraSeats, seatStatus]);

  const extraSeatsDetail = useMemo(() => {
    if (!seatStatus?.modules) return [];
    const details = [];
    for (const [modId, isSel] of Object.entries(selectedModules)) {
      if (!isSel) continue;
      const count = extraSeats[modId] || 0;
      const unitPrice = Number(seatStatus.modules[modId]?.unitPrice || 0);
      if (count > 0 && unitPrice > 0) {
        const modObj = modules.find((m) => m.id === modId);
        details.push({ moduleId: modId, moduleName: modObj?.name || modId, count, unitPrice, amount: count * unitPrice });
      }
    }
    return details;
  }, [selectedModules, extraSeats, seatStatus, modules]);

  const subscriptionTotal = calculateSubscriptionTotal(allModules, selectedModules, serviceCredits, totalExtraAmount, appUser?.activeModules);
  const aiTokenPrice = calculateAiTokenPrice(aiTokenAmount, aiPricingConfig);

  const { handleChargeTokens, handleSubscribe } = useBillingPaymentActions({
    agreePenalty: consent, aiPricingConfig, apiFetch, appUser, selectedModules, extraSeats, setExtraSeats, seatStatus,
    setAiTokenAmount, setIsChargingTokens, subscriptionTotal, t, serverRights,
  });

  const handleAiTokenAmountBlur = () => {
    if (aiTokenAmount < 100) { setAiTokenAmount(100); toast.info(t('최소 충전 수량은 100개입니다.')); }
  };

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto space-y-8 animate-in fade-in duration-300">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black text-slate-900 dark:text-white">{t('구독 및 빌링 설정')}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('전사 ERP 구독 플랜, 추가 모듈 및 AI 토큰을 관리합니다.')}</p>
        </div>
      </div>

      <BillingOverview
        appUser={appUser} formatCurrency={formatCurrency} t={t} trialDaysLeft={trialDaysLeft}
        selectedModuleCount={Object.values(selectedModules).filter(Boolean).length} serviceCredits={serviceCredits}
      />

      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-1">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button key={tab.id} type="button" onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-6 py-3 font-bold text-sm rounded-t-xl transition-all border-b-2 ${
                isActive ? tab.activeClass : 'border-transparent text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
              }`}>
              <Icon className="w-4 h-4" />
              <span>{{ subscription: t('1. 구독 플랜 & 모듈 관리'), 'ai-tokens': t('2. AI 스마트 토큰 충전'), history: t('3. 결제 수단 & 영수증 이력') }[tab.id]}</span>
            </button>
          );
        })}
      </div>

      <div className="pt-2">
        {activeTab === 'subscription' && (
          <SubscriptionModuleTab
            modules={modules} selectedModules={selectedModules} onToggleModule={toggleModule}
            subscriptionTotal={subscriptionTotal} serviceCredits={serviceCredits} agreePenalty={consent as any}
            onAgreePenaltyChange={setConsent as any} onSubscribe={handleSubscribe} formatCurrency={formatCurrency} t={t}
            extraSeats={extraSeats} onExtraSeatsChange={(modId, count) => setExtraSeats((prev) => ({ ...prev, [modId]: count }))}
            seatStatus={seatStatus} extraSeatAmount={totalExtraAmount} extraSeatsDetail={extraSeatsDetail}
            subscriptionEndDate={appUser?.subscription_end_date} seatShortfall={seatShortfall} serverRights={serverRights}
          />
        )}
        {activeTab === 'ai-tokens' && (
          <AiTokenPurchaseTab
            aiTokenAmount={aiTokenAmount} aiTokenPrice={aiTokenPrice} aiPricingConfig={aiPricingConfig}
            onAiTokenAmountChange={setAiTokenAmount} onAiTokenAmountBlur={handleAiTokenAmountBlur}
            onChargeTokens={() => handleChargeTokens(aiTokenAmount)}
            serverTokens={serverRights ? { balance: Number(serverRights.aiTokenBalance ?? 0) } : null}
            isChargingTokens={isChargingTokens} formatCurrency={formatCurrency} t={t}
          />
        )}
        {activeTab === 'history' && <BillingHistoryTab t={t} />}
      </div>
    </div>
  );
}

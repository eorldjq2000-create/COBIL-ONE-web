'use client';

import React, { useState } from 'react';
import { Check, Layers } from 'lucide-react';
import { toast } from 'sonner';
import { useApiClient } from '@/lib/apiClient';
import { isRequiredModule } from '@/lib/subscription/moduleCatalog';
import type { BillingModule } from '../billingData';
import { BillingSummaryCard, ExtraSeatDetailItem } from '../BillingSummaryCard';
import { ExtraSeatsInput } from '../ExtraSeatsInput';
import { AddonSubscriptionCard } from '@/components/billing/AddonSubscriptionCard';
import { CouponInput, AppliedCoupon } from '../CouponInput';
import { ModuleLinksBox } from '../ModuleLinksBox';
import { ModulePurchaseResult } from '../ModulePurchaseResult';
import { ownedModuleIds, type RightsView } from '@/lib/subscription/modulePurchaseView';

interface SubscriptionModuleTabProps {
  modules: BillingModule[];
  selectedModules: Record<string, boolean>;
  onToggleModule: (moduleId: string, qty?: number) => void;
  subscriptionTotal: {
    basePrice: number; discountRate: number; discountAmount: number; appliedCredits: number; finalPrice: number; invalid: boolean;
  };
  serviceCredits: number;
  agreePenalty: boolean;
  onAgreePenaltyChange: (val: boolean) => void;
  onSubscribe: (couponCode?: string) => void;
  formatCurrency: (value: number) => string;
  t: (key: string) => string;
  extraSeats?: Record<string, number>;
  onExtraSeatsChange?: (moduleId: string, count: number) => void;
  seatStatus?: any;
  extraSeatAmount?: number;
  extraSeatsDetail?: ExtraSeatDetailItem[];
  subscriptionEndDate?: unknown;
  seatShortfall?: boolean;
  selectedAddons?: Record<string, boolean>;
  addonQuantities?: Record<string, number>;
  onToggleAddon?: (id: any) => void;
  onAddonQtyChange?: (id: any, qty: number) => void;
  serverRights?: RightsView | null;
}

export function SubscriptionModuleTab(props: SubscriptionModuleTabProps) {
  const {
    modules, selectedModules, onToggleModule, subscriptionTotal, serviceCredits, agreePenalty, onAgreePenaltyChange,
    onSubscribe, formatCurrency, t, extraSeats = {}, onExtraSeatsChange, seatStatus, extraSeatAmount = 0,
    extraSeatsDetail = [], subscriptionEndDate, seatShortfall, selectedAddons, addonQuantities, onToggleAddon, onAddonQtyChange,
    serverRights,
  } = props;

  const [appliedCoupon, setAppliedCoupon] = useState<AppliedCoupon | null>(null);
  const apiFetch = useApiClient();

  const handleApplyCoupon = async (code: string) => {
    try {
      const res = await apiFetch('/api/portone/coupon-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ coupon_code: code, selectedModules, extraSeats }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.message || t('유효하지 않거나 적용할 수 없는 쿠폰입니다.'));
        return false;
      }
      const data = await res.json();
      setAppliedCoupon({ code: data.coupon_code, discountAmount: data.discount_amount });
      toast.success(t('쿠폰이 성공적으로 적용되었습니다.'));
      return true;
    } catch {
      toast.error(t('쿠폰 확인 중 오류가 발생했습니다.'));
      return false;
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    toast.info(t('쿠폰이 해제되었습니다.'));
  };

  const hasFinance = Boolean(selectedModules.finance);
  const addonsSelected = selectedAddons || {
    addon_hometax: Boolean(selectedModules.addon_hometax),
    addon_bank: Boolean(selectedModules.addon_bank),
  };
  const addonQtys = addonQuantities || {
    addon_bank: typeof selectedModules.addon_bank === 'number' ? selectedModules.addon_bank : 1,
  };

  const couponDiscount = appliedCoupon?.discountAmount || 0;
  const finalPriceWithCoupon = Math.max(0, subscriptionTotal.finalPrice - couponDiscount);
  const owned: string[] = ownedModuleIds(serverRights?.modules);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
      <div className="lg:col-span-2 space-y-6">
        <ModulePurchaseResult />
        <div className="space-y-4">
          <div className="flex items-center gap-2 mb-2">
            <Layers className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="text-xl font-bold">{t('선택 가능한 ERP 모듈')}</h2>
          </div>

          {modules.map((module) => {
            const isSelected = selectedModules[module.id];
            const modSeatInfo = seatStatus?.modules?.[module.id];
            const isReq = module.required || isRequiredModule(module.id);

            return (
              <div
                key={module.id}
                data-testid={`module-card-${module.id}`}
                onClick={() => onToggleModule(module.id)}
                className={`p-5 border-2 rounded-2xl transition-all ${
                  isReq ? 'opacity-90 bg-neutral-50 dark:bg-neutral-900/50 cursor-default' : 'cursor-pointer hover:border-blue-400'
                } ${isSelected ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10 shadow-sm' : 'border-neutral-200 dark:border-neutral-800'}`}
              >
                <div className="flex items-start gap-4">
                  <div className={`mt-1 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 ${isSelected ? 'bg-blue-600 border-blue-600 text-white shadow-sm' : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900'}`}>
                    {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                  </div>
                  <div className="flex-1">
                    <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-1 gap-2">
                      <div className="flex items-center gap-2">
                        <div className="text-blue-600 dark:text-blue-400">{module.icon}</div>
                        <h3 className="font-bold text-lg">{module.nameKey && t(module.nameKey) !== module.nameKey ? t(module.nameKey) : t(module.name)}</h3>
                        {isReq && <span className="px-2 py-0.5 text-xs border border-neutral-300 dark:border-neutral-600 text-neutral-500 rounded-md">{t('필수')}</span>}
                        {owned.includes(module.id) && !isReq && <span className="px-2 py-0.5 bg-green-100 dark:bg-green-950 text-green-700 dark:text-green-300 rounded-md text-xs font-bold">{t('사용 중')}</span>}
                        {isSelected && !isReq && <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-md text-xs font-bold">✓ {t('선택됨')}</span>}
                      </div>
                      <div className="flex items-center gap-2">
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
                {isSelected && modSeatInfo && onExtraSeatsChange && (
                  <ExtraSeatsInput moduleId={module.id} count={extraSeats[module.id] || 0} onChange={(cnt) => onExtraSeatsChange(module.id, cnt)} included={modSeatInfo.included ?? 5} bonus={modSeatInfo.bonus ?? 0} used={modSeatInfo.used ?? 0} unitPrice={modSeatInfo.unitPrice ?? 0} formatCurrency={formatCurrency} t={t} />
                )}
              </div>
            );
          })}
        </div>
        <ModuleLinksBox owned={owned} selected={selectedModules} t={t} />

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
          <AddonSubscriptionCard
            selectedAddons={addonsSelected}
            addonQuantities={addonQtys}
            onToggleAddon={onToggleAddon || ((id) => onToggleModule(id))}
            onQtyChange={onAddonQtyChange || ((id, q) => onToggleModule(id, q))}
            formatCurrency={formatCurrency}
            hasFinanceAccess={hasFinance}
            t={t}
          />
        </div>
      </div>

      <div className="sticky top-6">
        <CouponInput
          t={t}
          formatCurrency={formatCurrency}
          appliedCoupon={appliedCoupon}
          onApplyCoupon={handleApplyCoupon}
          onRemoveCoupon={handleRemoveCoupon}
        />
        <BillingSummaryCard
          agreePenalty={agreePenalty} aiTokenAmount={0} appliedCredits={subscriptionTotal.appliedCredits}
          basePrice={subscriptionTotal.basePrice} discountAmount={subscriptionTotal.discountAmount}
          discountRate={subscriptionTotal.discountRate} finalPrice={finalPriceWithCoupon}
          formatCurrency={formatCurrency} invalid={subscriptionTotal.invalid} isChargingTokens={false}
          onAgreePenaltyChange={onAgreePenaltyChange} onChargeTokens={() => {}}
          onSubscribe={() => onSubscribe(appliedCoupon?.code)}
          serviceCredits={serviceCredits} t={t} extraSeatAmount={extraSeatAmount}
          extraSeatsDetail={extraSeatsDetail} subscriptionEndDate={subscriptionEndDate} seatShortfall={seatShortfall}
          couponCode={appliedCoupon?.code} couponDiscount={couponDiscount}
          hasAddonSelected={Boolean(addonsSelected.addon_bank || addonsSelected.addon_hometax || Object.entries(selectedModules || {}).some(([k, v]) => k.startsWith('addon_') && Boolean(v)))}
        />
      </div>
    </div>
  );
}

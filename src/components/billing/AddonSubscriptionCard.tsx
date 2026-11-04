'use client';

import React from 'react';
import { Check, Building2, Landmark, Plus, Minus, AlertCircle } from 'lucide-react';
import type { AddonId } from '@/lib/subscription/moduleCatalog';

export interface AddonSubscriptionCardProps {
  selectedAddons: Record<string, boolean>;
  addonQuantities: Record<string, number>;
  onToggleAddon: (addonId: AddonId) => void;
  onQtyChange: (addonId: AddonId, qty: number) => void;
  formatCurrency: (value: number) => string;
  hasFinanceAccess: boolean;
  t: (key: string) => string;
}

export function AddonSubscriptionCard({
  selectedAddons,
  addonQuantities,
  onToggleAddon,
  onQtyChange,
  formatCurrency,
  hasFinanceAccess,
  t,
}: AddonSubscriptionCardProps) {
  const isHometaxSelected = Boolean(selectedAddons.addon_hometax);
  const isBankSelected = Boolean(selectedAddons.addon_bank);
  const bankQty = Math.max(1, addonQuantities.addon_bank || 1);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-bold text-slate-900 dark:text-white">
            {t('연동 부가 옵션 (유료)')}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('국세청 홈택스 및 은행 계좌 자동 수집을 위한 공식 정액제 옵션입니다.')}
          </p>
        </div>
        {!hasFinanceAccess && (
          <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 rounded-lg">
            <AlertCircle className="w-3.5 h-3.5" />
            {t('회계 모듈 구독 필요')}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 홈택스 자동수집 카드 */}
        <div
          onClick={() => hasFinanceAccess && onToggleAddon('addon_hometax')}
          className={`p-5 border-2 rounded-2xl transition-all ${
            !hasFinanceAccess
              ? 'opacity-60 cursor-not-allowed bg-slate-50 dark:bg-slate-900/40 border-slate-200'
              : isHometaxSelected
                ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10 shadow-sm cursor-pointer'
                : 'border-slate-200 dark:border-slate-800 hover:border-blue-300 cursor-pointer'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              className={`mt-1 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors ${
                isHometaxSelected
                  ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
              }`}
            >
              {isHometaxSelected && <Check className="w-4 h-4 stroke-[3]" />}
            </div>
            <div className="flex-1">
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="font-bold text-slate-900 dark:text-white">
                    {t('홈택스 자동수집')}
                  </span>
                </div>
                <div className="text-right">
                  <span className="font-bold text-slate-900 dark:text-white">
                    {formatCurrency(40000)}
                  </span>
                  <span className="text-xs text-slate-500 font-normal">{t('/월 (회사당)')}</span>
                </div>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                {t('홈택스 전자세금계산서·현금영수증 자동수집 (회사당 월 정액)')}
              </p>
            </div>
          </div>
        </div>

        {/* 은행 계좌 자동수집 카드 (계좌 수량 선택) */}
        <div
          className={`p-5 border-2 rounded-2xl transition-all ${
            !hasFinanceAccess
              ? 'opacity-60 cursor-not-allowed bg-slate-50 dark:bg-slate-900/40 border-slate-200'
              : isBankSelected
                ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10 shadow-sm'
                : 'border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-start gap-3">
            <div
              onClick={() => hasFinanceAccess && onToggleAddon('addon_bank')}
              className={`mt-1 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isBankSelected
                  ? 'bg-blue-600 border-blue-600 text-white shadow-sm'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900'
              }`}
            >
              {isBankSelected && <Check className="w-4 h-4 stroke-[3]" />}
            </div>
            <div className="flex-1 space-y-3">
              <div
                onClick={() => hasFinanceAccess && onToggleAddon('addon_bank')}
                className="cursor-pointer"
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <Landmark className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span className="font-bold text-slate-900 dark:text-white">
                      {t('은행 계좌 자동수집')}
                    </span>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {formatCurrency(7000 * bankQty)}
                    </span>
                    <span className="text-xs text-slate-500 font-normal">{t('/월')}</span>
                  </div>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  {t('은행 계좌 거래내역 자동수집 (계좌당 월 7,000원)')}
                </p>
              </div>

              {isBankSelected && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    {t('연동 대상 계좌 수')}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={bankQty <= 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        onQtyChange('addon_bank', Math.max(1, bankQty - 1));
                      }}
                      className="p-1 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-8 text-center font-bold font-mono text-sm">
                      {bankQty}
                    </span>
                    <button
                      type="button"
                      disabled={bankQty >= 50}
                      onClick={(e) => {
                        e.stopPropagation();
                        onQtyChange('addon_bank', Math.min(50, bankQty + 1));
                      }}
                      className="p-1 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    <span className="text-xs text-slate-500">{t('개 계좌')}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

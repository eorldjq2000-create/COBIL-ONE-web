'use client';

import React from 'react';
import { Zap, Sparkles, ShieldCheck } from 'lucide-react';
import type { AiPricingConfig } from '../billingData';
import { TokenQuoteSummary } from '../TokenQuoteSummary';

interface AiTokenPurchaseTabProps {
  serverTokens?: { balance: number } | null;
  aiTokenAmount: number;
  aiTokenPrice: { discountRate: number; finalPrice: number; originalPrice: number };
  aiPricingConfig: AiPricingConfig;
  onAiTokenAmountChange: (amount: number) => void;
  onAiTokenAmountBlur: () => void;
  onChargeTokens: () => void;
  isChargingTokens: boolean;
  formatCurrency: (value: number) => string;
  t: (key: string) => string;
}

export function AiTokenPurchaseTab({
  serverTokens,
  aiTokenAmount,
  aiTokenPrice,
  aiPricingConfig,
  onAiTokenAmountChange,
  onAiTokenAmountBlur,
  onChargeTokens,
  isChargingTokens,
  formatCurrency,
  t,
}: AiTokenPurchaseTabProps) {
  return (
    <div className="max-w-4xl mx-auto space-y-8">
      {/* 안내 배너 */}
      <div className="p-8 bg-gradient-to-br from-purple-900/10 via-purple-600/5 to-transparent border-2 border-purple-200 dark:border-purple-800/60 rounded-3xl space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white flex items-center justify-center shadow-lg shadow-purple-500/30">
            <Zap className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              {t('AI 스마트 토큰 충전')}
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
                Auto-Scalable
              </span>
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {t('최소 100개부터 원하는 만큼 자유롭게 충전하세요. 구매 수량이 많아질수록 실시간 구간 할인율이 적용됩니다.')}
            </p>
          </div>
        </div>

        {/* 빠른 선택 버튼 */}
        <div className="grid grid-cols-3 gap-4">
          {[1000, 3000, 5000].map((amount) => (
            <button
              key={amount}
              type="button"
              onClick={() => onAiTokenAmountChange(amount)}
              className={`py-4 px-6 rounded-2xl font-bold text-base transition-all border-2 flex flex-col items-center gap-1 ${
                aiTokenAmount === amount
                  ? 'border-purple-600 bg-purple-600 text-white shadow-lg shadow-purple-500/25 scale-[1.02]'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-purple-400'
              }`}
            >
              <span>{amount.toLocaleString()} Tokens</span>
              <span className={`text-xs ${aiTokenAmount === amount ? 'text-purple-200' : 'text-slate-400'}`}>
                {amount === 5000 ? '🔥 인기 패키지 (최대 할인)' : '추천 수량'}
              </span>
            </button>
          ))}
        </div>

        {/* 수량 직접 입력 */}
        <div>
          <label
            htmlFor="custom-token-input"
            className="block text-sm font-bold text-slate-700 dark:text-slate-300 mb-2"
          >
            {t('충전 수량 (최소 100개)')}
          </label>
          <div className="relative">
            <input
              id="custom-token-input"
              type="number"
              min="100"
              value={aiTokenAmount}
              onChange={(e) =>
                onAiTokenAmountChange(Number.parseInt(e.target.value, 10) || 0)
              }
              onBlur={onAiTokenAmountBlur}
              className="w-full text-center text-3xl font-black text-purple-950 dark:text-purple-100 bg-white dark:bg-slate-900 border-2 border-purple-300 dark:border-purple-700 rounded-2xl py-4 focus:outline-none focus:ring-4 focus:ring-purple-500/20"
            />
            <span className="absolute right-6 top-1/2 -translate-y-1/2 font-bold text-purple-400">
              Tokens
            </span>
          </div>
        </div>

        {/* 결제 요약 및 결제 버튼 */}
        {serverTokens ? (
          <TokenQuoteSummary
            quantity={aiTokenAmount}
            balance={serverTokens.balance}
            onQuantityChange={onAiTokenAmountChange}
            onCharge={onChargeTokens}
            isCharging={isChargingTokens}
            formatCurrency={formatCurrency}
            t={t}
          />
        ) : (
          <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-purple-100 dark:border-purple-900/40 space-y-4">
            <div className="flex justify-between items-center text-sm text-slate-500">
              <span>
                {t('총 상품 금액')} ({formatCurrency(aiPricingConfig.pricePerToken)}
                {t('/개')})
              </span>
              <span className="line-through">{formatCurrency(aiTokenPrice.originalPrice)}</span>
            </div>

            <div className="flex justify-between items-center font-bold text-purple-600 dark:text-purple-400">
              <div className="flex items-center gap-2">
                <span>{t('실시간 구간 할인')}</span>
                {aiTokenPrice.discountRate > 0 && (
                  <span className="bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 px-2 py-0.5 rounded-full text-xs">
                    {aiTokenPrice.discountRate}% {t('적용')}
                  </span>
                )}
              </div>
              <span>- {formatCurrency(aiTokenPrice.originalPrice - aiTokenPrice.finalPrice)}</span>
            </div>

            <div className="border-t border-dashed border-purple-200 dark:border-purple-800 pt-4 flex justify-between items-end">
              <div>
                <span className="text-xs text-slate-400 block">{t('최종 결제 금액')}</span>
                <span className="text-3xl font-black text-purple-600 dark:text-purple-400">
                  {formatCurrency(aiTokenPrice.finalPrice)}
                </span>
              </div>

              <button
                type="button"
                onClick={onChargeTokens}
                disabled={isChargingTokens || aiTokenAmount < 100}
                className="px-8 py-3.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-base shadow-lg shadow-purple-500/25 transition-all disabled:opacity-50 flex items-center gap-2"
              >
                <Sparkles className="w-5 h-5" />
                {isChargingTokens ? t('결제 진행 중...') : t('즉시 충전하기')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

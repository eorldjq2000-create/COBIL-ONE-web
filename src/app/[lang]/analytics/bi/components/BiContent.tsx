"use client";

import React, { useState, useEffect } from 'react';
import { TrendingUp, BarChart3, BellRing, ShoppingCart } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { calculateAbcClassification } from '@/lib/analytics/abcEngine';
import { calculateAiMrpDemand } from '@/lib/analytics/aiMrpEngine';
import { formatNumber } from '@/components/costing/costFormatters';
import { toast } from 'sonner';

interface ProductMarginItem {
  product_id: string;
  product_name: string;
  sales_amount: number;
  total_qty: number;
  cost_amount: number | null;
  margin_amount: number | null;
  margin_rate: number | null;
  current_stock_qty?: number;
  lead_time_days?: number;
  pending_po_qty?: number;
}

export default function BiContent() {
  const { t } = useLanguage();
  const { isDemoMode } = useFeatureFlags();
  const [productList, setProductList] = useState<ProductMarginItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isDispatching, setIsDispatching] = useState<boolean>(false);

  useEffect(() => {
    async function loadBiData() {
      try {
        setIsLoading(true);
        const res = await fetch('/api/analytics/bi');
        if (res.ok) {
          const json = await res.json();
          setProductList(json.products || []);
        }
      } catch (err) {
        console.error('Failed to load BI analytics:', err);
      } finally {
        setIsLoading(false);
      }
    }
    loadBiData();
  }, []);

  // 상위 매출 품목 기반으로 MRP 소요량 산출 (실제 품목 데이터가 있거나 데모 모드일 때만 계산)
  const topProduct = productList[0];
  const hasMrpTarget = Boolean(topProduct) || isDemoMode;
  const mrpTargetCode = topProduct ? topProduct.product_id : 'RAW-ALU-01';
  const mrpTargetName = topProduct ? topProduct.product_name : '알루미늄 6061 가공재';
  const mrpTargetQty = topProduct ? topProduct.total_qty : 500;
  const avgMonthlyQty = topProduct ? Math.max(1, Math.round(topProduct.total_qty / 3)) : 400;
  const currentStockQty = topProduct ? (topProduct.current_stock_qty ?? 0) : 200;
  const pendingPoQty = topProduct ? (topProduct.pending_po_qty ?? 0) : 100;
  const leadTimeDays = topProduct ? (topProduct.lead_time_days ?? 7) : 7;

  const mrpForecast = hasMrpTarget
    ? calculateAiMrpDemand(mrpTargetCode, mrpTargetName, mrpTargetQty, avgMonthlyQty, 1.2, currentStockQty, pendingPoQty, leadTimeDays)
    : null;

  // abcEngine 연산 입력 형식 호환 (null 마진율은 0으로 전달하여 순위 산출)
  const abcCompatibleProducts = productList.map((p) => ({
    product_id: p.product_id,
    product_name: p.product_name,
    sales_amount: p.sales_amount,
    cost_amount: p.cost_amount ?? 0,
    margin_amount: p.margin_amount ?? 0,
    margin_rate: p.margin_rate ?? 0,
  }));

  const abcResults = calculateAbcClassification(abcCompatibleProducts);

  const handleDispatchRecommendation = async () => {
    if (!mrpForecast || mrpForecast.required_purchase_qty <= 0) return;
    try {
      setIsDispatching(true);
      const res = await fetch('/api/analytics/bi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DISPATCH_PURCHASE_RECOMMENDATION',
          payload: {
            itemCode: mrpForecast.item_code,
            recommendedQty: mrpForecast.required_purchase_qty,
            leadTimeDays: mrpForecast.lead_time_days,
          },
        }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || t('발주 추천 발송에 실패했습니다.'));
      }
      toast.success(json.message || t("구매팀에 {value0} EA 발주 추천 푸시가 발송되었습니다.").replace('{value0}', () => String(mrpForecast.required_purchase_qty)));
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsDispatching(false);
    }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-indigo-500" />
            {t('BI 다차원 경영 분석 & AI MRP 발주 알림 대시보드')}
          </h2>
          <p className="text-neutral-500 font-medium mt-0.5">{t('제품 ABC 등급 마진 분류 & 계절성 AI MRP 발주 추천')}</p>
        </div>
        <button
          onClick={handleDispatchRecommendation}
          disabled={isDispatching || !mrpForecast || mrpForecast.required_purchase_qty <= 0}
          className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
        >
          <BellRing className="w-4 h-4" /> {isDispatching ? t('발송 중...') : t('AI 권장 발주 푸시 발송')}
        </button>
      </div>

      {/* 1. ABC 등급 파레토 분석 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5">
          <BarChart3 className="w-4 h-4 text-purple-500" /> {t('제품 마진 기여도 ABC 등급 분류 (파레토 80/20)')}
        </h3>

        {isLoading ? (
          <div className="p-6 text-center text-neutral-400">{t('최근 90일 수주 데이터 분석 중...')}</div>
        ) : productList.length === 0 ? (
          <div className="p-6 text-center text-neutral-500 font-medium bg-neutral-50 dark:bg-neutral-800/40 rounded-xl">
            {t('최근 90일 수주가 없습니다')}
          </div>
        ) : (
          <div className="space-y-2">
            {abcResults.map((item) => {
              const originalProduct = productList.find((p) => p.product_id === item.product_id);
              const marginRateDisplay = originalProduct && originalProduct.margin_rate !== null
                ? `${originalProduct.margin_rate}%`
                : '-';

              return (
                <div key={item.product_id} className="p-3.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex items-center justify-between">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-neutral-900 dark:text-neutral-100">{item.product_name}</span>
                      <span className={`px-2 py-0.5 font-bold rounded text-[10px] ${
                        item.abc_class === 'A' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' :
                        item.abc_class === 'B' ? 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300' : 'bg-neutral-200 text-neutral-700'
                      }`}>
                        {item.abc_class} {t('등급')} ({item.cumulative_sales_ratio}% {t('누적')})
                      </span>
                    </div>
                    <p className="text-neutral-500">{t('마진율')}: {marginRateDisplay}</p>
                  </div>
                  <span className="font-bold font-mono text-sm text-emerald-600 dark:text-emerald-400">
                    {item.sales_amount.toLocaleString()} {t('원')}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. AI 수요예측 & MRP 소요량 권장 카드 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
          <ShoppingCart className="w-4 h-4" /> {t('AI 계절성 수요예측 MRP 자재 소요량 추천')}
        </h3>
        {isLoading ? (
          <div className="p-6 text-center text-neutral-400">{t('MRP 자재 소요량 산출 중...')}</div>
        ) : !mrpForecast ? (
          <div className="p-6 text-center text-neutral-500 font-medium bg-neutral-50 dark:bg-neutral-800/40 rounded-xl">
            {t('최근 90일 수주 및 자재 소요 데이터가 없어 MRP 추천 대상이 없습니다')}
          </div>
        ) : (
          <div className="p-4 bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 rounded-xl space-y-2">
            <div className="flex justify-between items-center font-bold">
              <span>{mrpForecast.item_name} ({mrpForecast.item_code})</span>
              <span className="text-rose-600 dark:text-rose-400 font-mono text-sm">
                {t('부족 필요량')}: +{formatNumber(mrpForecast.required_purchase_qty)} EA ({t('리드타임')} {mrpForecast.lead_time_days}{t('일')})
              </span>
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              * {t('수주')} {formatNumber(mrpForecast.confirmed_order_qty)}{t('개')} + {t('계절 보정 예측')} {formatNumber(mrpForecast.ai_forecast_demand_qty)}{t('개')} - ({t('가용재고')} {formatNumber(mrpForecast.current_stock_qty)}{t('개')} + {t('기발주')} {formatNumber(mrpForecast.pending_po_qty)}{t('개')}) = {t('총')} {formatNumber(mrpForecast.required_purchase_qty)}{t('개 필요 구매량 자동 연산')}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

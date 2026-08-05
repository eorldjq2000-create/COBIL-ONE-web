"use client"

import React, { useState } from 'react'
import { TrendingUp, BarChart3, BellRing, CheckCircle2, AlertCircle, ShoppingCart } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { calculateAbcClassification, ProductSalesMargin } from '@/lib/analytics/abcEngine'
import { calculateAiMrpDemand } from '@/lib/analytics/aiMrpEngine'
import { toast } from 'sonner'

export default function EnterpriseBiPage() {
  const { t } = useLanguage()

  // 샘플 제품 마진 데이터
  const sampleProducts: ProductSalesMargin[] = [
    { product_id: 'PRD-001', product_name: '고성능 서보모터', sales_amount: 150000000, cost_amount: 90000000, margin_amount: 60000000, margin_rate: 40 },
    { product_id: 'PRD-002', product_name: '산업용 제어기 PCB', sales_amount: 35000000, cost_amount: 21000000, margin_amount: 14000000, margin_rate: 40 },
    { product_id: 'PRD-003', product_name: '보조 연결 케이블', sales_amount: 8000000, cost_amount: 6000000, margin_amount: 2000000, margin_rate: 25 },
  ]

  const abcResults = calculateAbcClassification(sampleProducts)

  // 샘플 AI MRP 자재 소요량
  const mrpForecast = calculateAiMrpDemand('RAW-ALU-01', '알루미늄 6061 가공재', 500, 400, 1.2, 200, 100, 7)

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-indigo-500" />
            {t('Phase 9 BI 다차원 경영 분석 & AI MRP 발주 알림 대시보드')}
          </h2>
          <p className="text-neutral-500 font-medium mt-0.5">제품 ABC 등급 마진 분류 & 계절성 AI MRP 발주 추천</p>
        </div>
        <button
          onClick={() => toast.success(`구매팀에 ${mrpForecast.required_purchase_qty} EA 발주 추천 푸시가 발송되었습니다.`)}
          className="px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5"
        >
          <BellRing className="w-4 h-4" /> AI 권장 발주 푸시 발송
        </button>
      </div>

      {/* 1. ABC 등급 파레토 분석 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5">
          <BarChart3 className="w-4 h-4 text-purple-500" /> 제품 마진 기여도 ABC 등급 분류 (파레토 80/20)
        </h3>
        <div className="space-y-2">
          {abcResults.map((item) => (
            <div key={item.product_id} className="p-3.5 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex items-center justify-between">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">{item.product_name}</span>
                  <span className={`px-2 py-0.5 font-bold rounded text-[10px] ${
                    item.abc_class === 'A' ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300' :
                    item.abc_class === 'B' ? 'bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300' : 'bg-neutral-200 text-neutral-700'
                  }`}>
                    {item.abc_class} 등급 ({item.cumulative_sales_ratio}% 누적)
                  </span>
                </div>
                <p className="text-neutral-500">마진율: {item.margin_rate}%</p>
              </div>
              <span className="font-bold font-mono text-sm text-emerald-600 dark:text-emerald-400">
                {item.sales_amount.toLocaleString()} 원
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* 2. AI 수요예측 & MRP 소요량 권장 카드 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
          <ShoppingCart className="w-4 h-4" /> AI 계절성 수요예측 MRP 자재 소요량 추천
        </h3>
        <div className="p-4 bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 rounded-xl space-y-2">
          <div className="flex justify-between items-center font-bold">
            <span>{mrpForecast.item_name} ({mrpForecast.item_code})</span>
            <span className="text-rose-600 dark:text-rose-400 font-mono text-sm">
              부족 필요량: +{mrpForecast.required_purchase_qty.toLocaleString()} EA (리드타임 {mrpForecast.lead_time_days}일)
            </span>
          </div>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            * 수주 500개 + AI 계절 예측 480개 - (가용재고 200개 + 기발주 100개) = 총 680개 필요 구매량 자동 연산
          </p>
        </div>
      </div>
    </div>
  )
}

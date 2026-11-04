"use client"

import React from 'react'
import { DollarSign } from 'lucide-react'
import PricingIncreaseWarning from './PricingIncreaseWarning'

interface AdminPricingSectionProps {
  appUser: any
  priceCore: number
  setPriceCore: (v: number) => void
  discountCore: number
  setDiscountCore: (v: number) => void
  priceScm: number
  setPriceScm: (v: number) => void
  discountScm: number
  setDiscountScm: (v: number) => void
  priceFinance: number
  setPriceFinance: (v: number) => void
  discountFinance: number
  setDiscountFinance: (v: number) => void
  priceSales: number
  setPriceSales: (v: number) => void
  discountSales: number
  setDiscountSales: (v: number) => void
  priceProduction: number
  setPriceProduction: (v: number) => void
  discountProduction: number
  setDiscountProduction: (v: number) => void
  priceHr: number
  setPriceHr: (v: number) => void
  discountHr: number
  setDiscountHr: (v: number) => void
  priceApproval: number
  setPriceApproval: (v: number) => void
  discountApproval: number
  setDiscountApproval: (v: number) => void
  pricePerToken: number
  setPricePerToken: (v: number) => void
  discountToken1k: number
  setDiscountToken1k: (v: number) => void
  discountToken3k: number
  setDiscountToken3k: (v: number) => void
  discountToken5k: number
  setDiscountToken5k: (v: number) => void
  globalDiscount: number
  setGlobalDiscount: (v: number) => void
  isSavingPricing: boolean
  applyGlobalDiscount: () => void
  handleSavePricing: () => void
}

export default function AdminPricingSection({
  appUser,
  priceCore, setPriceCore, discountCore, setDiscountCore,
  priceScm, setPriceScm, discountScm, setDiscountScm,
  priceFinance, setPriceFinance, discountFinance, setDiscountFinance,
  priceSales, setPriceSales, discountSales, setDiscountSales,
  priceProduction, setPriceProduction, discountProduction, setDiscountProduction,
  priceHr, setPriceHr, discountHr, setDiscountHr,
  priceApproval, setPriceApproval, discountApproval, setDiscountApproval,
  pricePerToken = 1.5, setPricePerToken,
  discountToken1k = 10, setDiscountToken1k,
  discountToken3k = 20, setDiscountToken3k,
  discountToken5k = 30, setDiscountToken5k,
  globalDiscount, setGlobalDiscount, isSavingPricing, applyGlobalDiscount, handleSavePricing
}: AdminPricingSectionProps) {
  if (!appUser) return null

  const modules = [
    { label: "기본 플랫폼 (필수)", price: priceCore, setPrice: setPriceCore, discount: discountCore, setDiscount: setDiscountCore },
    { label: "스마트 SCM & 물류", price: priceScm, setPrice: setPriceScm, discount: discountScm, setDiscount: setDiscountScm },
    { label: "스마트 회계 & 세무", price: priceFinance, setPrice: setPriceFinance, discount: discountFinance, setDiscount: setDiscountFinance },
    { label: "영업 & 구매 사이클", price: priceSales, setPrice: setPriceSales, discount: discountSales, setDiscount: setDiscountSales },
    { label: "생산 & 다단계 BOM", price: priceProduction, setPrice: setPriceProduction, discount: discountProduction, setDiscount: setDiscountProduction },
    { label: "인사 & 급여", price: priceHr, setPrice: setPriceHr, discount: discountHr, setDiscount: setDiscountHr },
    { label: "전자결재 & 통제", price: priceApproval, setPrice: setPriceApproval, discount: discountApproval, setDiscount: setDiscountApproval }
  ]

  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-blue-200 dark:border-blue-900/50 shadow-sm space-y-6">
      <div className="flex items-center gap-3">
        <div className="p-3 bg-blue-600 text-white rounded-xl font-bold">
          <DollarSign className="w-6 h-6" />
        </div>
        <div>
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">ERP 모듈 및 AI 토큰 요금제 설정 (Master 전용)</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">각 모듈 정상가 및 할인율, AI 토큰 충전 패키지 가격을 관리합니다.</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-end gap-2 bg-blue-100/50 dark:bg-blue-900/30 p-4 rounded-lg border border-blue-200 dark:border-blue-800">
        <div className="flex-1 w-full space-y-1.5">
          <label htmlFor="global-discount" className="text-sm font-bold text-blue-800 dark:text-blue-300">전체 할인율 일괄 적용 (%)</label>
          <input 
            id="global-discount"
            type="number" 
            value={globalDiscount}
            onChange={(e) => setGlobalDiscount(Number(e.target.value))}
            className="w-full p-2 border border-blue-300 dark:border-blue-700 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <button
          onClick={applyGlobalDiscount}
          className="w-full sm:w-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors text-sm h-[42px]"
        >
          일괄 적용
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {modules.map((mod, idx) => (
          <div key={idx} className="space-y-3 bg-white dark:bg-black p-4 rounded-xl border border-neutral-200 dark:border-neutral-800">
            <h4 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 block border-b pb-2">{mod.label}</h4>
            <div className="flex gap-2">
              <div className="flex-1 space-y-1">
                <label htmlFor={`mod-price-${idx}`} className="text-xs text-neutral-500 block">정상가 (원)</label>
                <input
                  id={`mod-price-${idx}`}
                  type="number"
                  step="1000"
                  min="0"
                  value={mod.price === 0 ? '' : mod.price}
                  onChange={(e) => mod.setPrice(e.target.value === '' ? 0 : Math.max(0, parseInt(e.target.value, 10) || 0))}
                  className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono font-bold"
                  placeholder="0"
                />
              </div>
              <div className="w-20 space-y-1">
                <label htmlFor={`mod-discount-${idx}`} className="text-xs text-neutral-500 block">할인 (%)</label>
                <input
                  id={`mod-discount-${idx}`}
                  type="number"
                  step="1"
                  min="0"
                  max="100"
                  value={mod.discount === 0 ? '' : mod.discount}
                  onChange={(e) => mod.setDiscount(e.target.value === '' ? 0 : Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))}
                  className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black text-red-500 font-bold font-mono"
                  placeholder="0"
                />
              </div>
            </div>
            <div className="text-right text-sm">
              <span className="text-neutral-500 text-xs mr-2">할인 적용가:</span>
              <span className="font-bold text-red-600 font-mono">{(mod.price * (1 - mod.discount / 100)).toLocaleString()}원</span>
            </div>
          </div>
        ))}
      </div>

      {/* AI 토큰 실시간 단가 및 구간 할인율 설정 폼 */}
      <div className="pt-6 border-t border-purple-200 dark:border-purple-800 space-y-4">
        <h3 className="text-md font-bold text-purple-900 dark:text-purple-300">AI 토큰 단가 및 할인 구간 설정</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="space-y-1 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800">
            <label htmlFor="token-base-price" className="text-xs font-bold text-purple-700 dark:text-purple-300 block">1개당 기본 단가 (원)</label>
            <input
              id="token-base-price"
              type="number"
              step="0.1"
              min="0"
              value={pricePerToken === 0 ? '' : pricePerToken}
              onChange={(e) => setPricePerToken(e.target.value === '' ? 0 : Math.max(0, parseFloat(e.target.value) || 0))}
              className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono font-bold"
              placeholder="0.0"
            />
          </div>
          <div className="space-y-1 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800">
            <label htmlFor="token-discount-1k" className="text-xs font-bold text-purple-700 dark:text-purple-300 block">1,000개 구간 할인율 (%)</label>
            <input
              id="token-discount-1k"
              type="number"
              step="1"
              min="0"
              max="100"
              value={discountToken1k === 0 ? '' : discountToken1k}
              onChange={(e) => setDiscountToken1k(e.target.value === '' ? 0 : Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))}
              className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono font-bold text-blue-600"
              placeholder="0"
            />
          </div>
          <div className="space-y-1 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800">
            <label htmlFor="token-discount-3k" className="text-xs font-bold text-purple-700 dark:text-purple-300 block">3,000개 구간 할인율 (%)</label>
            <input
              id="token-discount-3k"
              type="number"
              step="1"
              min="0"
              max="100"
              value={discountToken3k === 0 ? '' : discountToken3k}
              onChange={(e) => setDiscountToken3k(e.target.value === '' ? 0 : Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))}
              className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono font-bold text-orange-600"
              placeholder="0"
            />
          </div>
          <div className="space-y-1 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800">
            <label htmlFor="token-discount-5k" className="text-xs font-bold text-purple-700 dark:text-purple-300 block">5,000개 구간 할인율 (%)</label>
            <input
              id="token-discount-5k"
              type="number"
              step="1"
              min="0"
              max="100"
              value={discountToken5k === 0 ? '' : discountToken5k}
              onChange={(e) => setDiscountToken5k(e.target.value === '' ? 0 : Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))}
              className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono font-bold text-red-600"
              placeholder="0"
            />
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-blue-200 dark:border-blue-800 flex justify-end">
        <button
          onClick={handleSavePricing}
          disabled={isSavingPricing}
          className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors text-sm disabled:opacity-50"
        >
          {isSavingPricing ? "설정 저장 중..." : "요금 설정 최종 저장"}
        </button>
      </div>
    </section>
  )
}

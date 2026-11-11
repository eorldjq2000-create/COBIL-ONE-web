"use client"

import React, { useState, useEffect } from 'react'
import { DollarSign, AlertTriangle } from 'lucide-react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db, auth } from '@/lib/firebase'
import { TokenCostSection } from './TokenCostSection'
import { ModulePriceSection } from './ModulePriceSection'

const fmt = (n: number) => new Intl.NumberFormat('ko-KR').format(Math.round(n))

export default function AdminPricingSection(props: any) {
  const {
    appUser, priceCore, setPriceCore, discountCore, setDiscountCore, priceScm, setPriceScm, discountScm, setDiscountScm,
    priceFinance, setPriceFinance, discountFinance, setDiscountFinance, priceSales, setPriceSales, discountSales, setDiscountSales,
    priceProduction, setPriceProduction, discountProduction, setDiscountProduction, priceHr, setPriceHr, discountHr, setDiscountHr,
    priceApproval, setPriceApproval, discountApproval, setDiscountApproval, pricePerToken = 1.5, setPricePerToken,
    discountToken1k = 10, setDiscountToken1k, discountToken3k = 20, setDiscountToken3k, discountToken5k = 30, setDiscountToken5k,
    globalDiscount, setGlobalDiscount, isSavingPricing, applyGlobalDiscount, handleSavePricing
  } = props
  if (!appUser) return null

  const [addonHometax, setAddonHometax] = useState(40000)
  const [addonBank, setAddonBank] = useState(7000)
  const [tiTokens, setTiTokens] = useState(200)

  useEffect(() => {
    return onSnapshot(doc(db, "SystemConfig", "Pricing"), (snap) => {
      if (!snap.exists()) return
      const d = snap.data()
      if (typeof d.addon_hometax_monthly === 'number') setAddonHometax(d.addon_hometax_monthly)
      if (typeof d.addon_bank_monthly_per_account === 'number') setAddonBank(d.addon_bank_monthly_per_account)
      if (typeof d.tax_invoice_tokens_per_issue === 'number') setTiTokens(d.tax_invoice_tokens_per_issue)
    })
  }, [])

  const onSave = async () => {
    try {
      const token = await auth.currentUser?.getIdToken()
      await fetch('/api/admin/pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
        body: JSON.stringify({
          addon_hometax_monthly: Number(addonHometax),
          addon_bank_monthly_per_account: Number(addonBank),
          tax_invoice_tokens_per_issue: Number(tiTokens),
        })
      })
    } catch {}
    handleSavePricing()
  }

  const hometaxMargin = addonHometax > 0 ? Math.round(((addonHometax - 30000) / addonHometax) * 100) : 0
  const bankMargin = addonBank > 0 ? Math.round(((addonBank - 5000) / addonBank) * 100) : 0
  const tiListKrw = Math.round(tiTokens * pricePerToken)
  const tiMaxKrw = Math.round(tiTokens * pricePerToken * 0.7)
  const tiBelowCost = tiMaxKrw < 200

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
        <div className="p-3 bg-blue-600 text-white rounded-xl font-bold"><DollarSign className="w-6 h-6" /></div>
        <div>
          <h2 className="text-xl font-bold text-neutral-900 dark:text-neutral-100">ERP 모듈 및 연동 옵션·토큰 요금제 설정</h2>
          <p className="text-xs text-neutral-500">모듈 정상가/할인율, 연동 부가 옵션, 세금계산서 토큰을 관리합니다.</p>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-end gap-2 bg-blue-100/50 dark:bg-blue-900/30 p-4 rounded-lg border border-blue-200 dark:border-blue-800">
        <div className="flex-1 w-full space-y-1.5">
          <label htmlFor="global-discount" className="text-sm font-bold text-blue-800 dark:text-blue-300">전체 할인율 일괄 적용 (%)</label>
          <input id="global-discount" type="number" value={globalDiscount} onChange={(e) => setGlobalDiscount(Number(e.target.value))} className="w-full p-2 border border-blue-300 dark:border-blue-700 rounded-lg bg-white dark:bg-black font-bold" />
        </div>
        <button onClick={applyGlobalDiscount} className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-sm h-[42px]">일괄 적용</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {modules.map((mod, idx) => (
          <div key={idx} className="space-y-3 bg-white dark:bg-black p-4 rounded-xl border border-neutral-200 dark:border-neutral-800">
            <h4 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 border-b pb-2">{mod.label}</h4>
            <div className="flex gap-2">
              <div className="flex-1 space-y-1">
                <label className="text-xs text-neutral-500 block">정상가 (원)</label>
                <input type="number" step="1000" min="0" value={mod.price === 0 ? '' : mod.price} onChange={(e) => mod.setPrice(Math.max(0, parseInt(e.target.value, 10) || 0))} className="w-full p-2 text-sm border rounded-lg font-mono font-bold" />
              </div>
              <div className="w-20 space-y-1">
                <label className="text-xs text-neutral-500 block">할인 (%)</label>
                <input type="number" min="0" max="100" value={mod.discount === 0 ? '' : mod.discount} onChange={(e) => mod.setDiscount(Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))} className="w-full p-2 text-sm border rounded-lg text-red-500 font-bold font-mono" />
              </div>
            </div>
            <div className="text-right text-sm">
              <span className="text-neutral-500 text-xs mr-2">할인 적용가:</span>
              <span className="font-bold text-red-600 font-mono">{fmt(mod.price * (1 - mod.discount / 100))}원</span>
            </div>
          </div>
        ))}
      </div>

      {/* 연동 부가 옵션 요금 (SPEC §4, §6) */}
      <div className="pt-6 border-t border-emerald-200 dark:border-emerald-800 space-y-4">
        <h3 className="text-md font-bold text-emerald-900 dark:text-emerald-300">연동 부가 옵션 요금 (원가 참고 및 마진율)</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800">
            <div className="flex justify-between items-center"><span className="text-sm font-bold">홈택스 자동수집 (회사당 월)</span><span className="text-xs text-neutral-500">원가 30,000원</span></div>
            <div className="flex items-center gap-2">
              <input type="number" step="1000" min="0" value={addonHometax} onChange={(e) => setAddonHometax(Math.max(0, parseInt(e.target.value, 10) || 0))} className="flex-1 p-2 text-sm border rounded-lg font-mono font-bold" />
              <span className="text-sm font-mono font-bold text-emerald-700">마진 {hometaxMargin}%</span>
            </div>
          </div>
          <div className="space-y-2 bg-emerald-50/50 dark:bg-emerald-950/20 p-4 rounded-xl border border-emerald-200 dark:border-emerald-800">
            <div className="flex justify-between items-center"><span className="text-sm font-bold">은행 계좌 자동수집 (계좌당 월)</span><span className="text-xs text-neutral-500">원가 5,000원</span></div>
            <div className="flex items-center gap-2">
              <input type="number" step="1000" min="0" value={addonBank} onChange={(e) => setAddonBank(Math.max(0, parseInt(e.target.value, 10) || 0))} className="flex-1 p-2 text-sm border rounded-lg font-mono font-bold" />
              <span className="text-sm font-mono font-bold text-emerald-700">마진 {bankMargin}%</span>
            </div>
          </div>
        </div>
      </div>

      {/* 세금계산서 발행 토큰 및 AI 단가 (SPEC §6, §7) */}
      <div className="pt-6 border-t border-purple-200 dark:border-purple-800 space-y-4">
        <h3 className="text-md font-bold text-purple-900 dark:text-purple-300">세금계산서 발행 토큰 및 AI 토큰 설정</h3>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="space-y-1 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800">
            <label className="text-xs font-bold text-purple-700 dark:text-purple-300 block">세금계산서 1건당 (토큰)</label>
            <input type="number" step="10" min="0" value={tiTokens} onChange={(e) => setTiTokens(Math.max(0, parseInt(e.target.value, 10) || 0))} className="w-full p-2 text-sm border rounded-lg font-mono font-bold" />
            <div className="text-[11px] text-neutral-500 mt-1">0 입력 시 무료 발행(토큰 차감 없음)</div>
            <div className="text-[11px] text-neutral-500 mt-1">정가 {fmt(tiListKrw)}원 / 최대할인 {fmt(tiMaxKrw)}원</div>
            {tiBelowCost && (
              <div className="flex items-center gap-1 text-[11px] text-red-600 font-bold mt-1">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>원가(200원) 미만입니다</span>
              </div>
            )}
          </div>
          <div className="space-y-1 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800">
            <label className="text-xs font-bold text-purple-700 dark:text-purple-300 block">1개당 기본 단가 (원)</label>
            <input type="number" step="0.1" min="0" value={pricePerToken === 0 ? '' : pricePerToken} onChange={(e) => setPricePerToken(Math.max(0, parseFloat(e.target.value) || 0))} className="w-full p-2 text-sm border rounded-lg font-mono font-bold" />
          </div>
          <div className="space-y-1 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800">
            <label className="text-xs font-bold text-purple-700 dark:text-purple-300 block">1,000개 할인 (%)</label>
            <input type="number" min="0" max="100" value={discountToken1k === 0 ? '' : discountToken1k} onChange={(e) => setDiscountToken1k(Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))} className="w-full p-2 text-sm border rounded-lg font-mono font-bold text-blue-600" />
          </div>
          <div className="space-y-1 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 rounded-xl border border-purple-200 dark:border-purple-800">
            <label className="text-xs font-bold text-purple-700 dark:text-purple-300 block">5,000개 할인 (%)</label>
            <input type="number" min="0" max="100" value={discountToken5k === 0 ? '' : discountToken5k} onChange={(e) => setDiscountToken5k(Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)))} className="w-full p-2 text-sm border rounded-lg font-mono font-bold text-red-600" />
          </div>
        </div>
      </div>

      <TokenCostSection />
      <ModulePriceSection />

      <div className="pt-4 border-t border-blue-200 dark:border-blue-800 flex justify-end">
        <button onClick={onSave} disabled={isSavingPricing} className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg text-sm disabled:opacity-50">
          {isSavingPricing ? "설정 저장 중..." : "요금 설정 최종 저장"}
        </button>
      </div>
    </section>
  )
}

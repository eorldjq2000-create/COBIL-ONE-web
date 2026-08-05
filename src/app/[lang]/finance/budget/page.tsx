"use client"

import React, { useState, useEffect } from 'react'
import { Wallet, PieChart, ShieldAlert, ArrowRightLeft, DollarSign, AlertCircle, CheckCircle2 } from 'lucide-react'
import { useLanguage } from '@/contexts/LanguageContext'
import { calculateAgingSummary, ReceivablePayableInvoice } from '@/lib/finance/agingEngine'
import { toast } from 'sonner'

export default function EnterpriseBudgetPage() {
  const { t } = useLanguage()

  // 예산 소진/가점유율 상태
  const [budgetData, setBudgetData] = useState({
    allocated: 100000000, // 1억원
    commitment: 15000000, // 1천5백만원 가점유
    actual: 62000000, // 6천2백만원 확정 집행
    carriedOver: 5000000, // 5백만원 이월금
  })

  // 다통화 채권 리스트 샘플
  const sampleInvoices: ReceivablePayableInvoice[] = [
    { invoice_id: 'INV-2026-001', client_name: '(주)한국테크', currency: 'KRW', amount_foreign: 25000000, due_date: '2026-07-01', type: 'AR' },
    { invoice_id: 'INV-2026-002', client_name: 'Global Supply Inc.', currency: 'USD', amount_foreign: 12000, due_date: '2026-06-15', type: 'AR' },
    { invoice_id: 'INV-2026-003', client_name: 'Tokyo Trading Corp', currency: 'JPY', amount_foreign: 1500000, due_date: '2026-04-20', type: 'AR' },
  ]

  const agingSummary = calculateAgingSummary(sampleInvoices)
  const totalLimit = budgetData.allocated + budgetData.carriedOver
  const totalUsed = budgetData.actual + budgetData.commitment
  const usagePercent = Math.min(100, Math.round((totalUsed / totalLimit) * 100))

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Wallet className="w-5 h-5 text-indigo-500" />
            {t('Phase 6 회계/자금 예산 통제 & 다통화 Aging 대시보드')}
          </h2>
          <p className="text-neutral-500 font-medium mt-0.5">2-Phase Commit 가점유 락 & K-IFRS 대손충당금 연산</p>
        </div>
        <button
          onClick={() => toast.success('부서간 예산 전용(Transfer) 기안 모달이 호출되었습니다.')}
          className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl shadow-xs transition flex items-center gap-1.5"
        >
          <ArrowRightLeft className="w-4 h-4" /> 예산 전용/이월 신청
        </button>
      </div>

      {/* 1. 예산 가점유율 & 소진 게이지 바 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
        <div className="flex justify-between items-center font-bold">
          <span className="text-sm flex items-center gap-1.5">
            <PieChart className="w-4 h-4 text-purple-500" /> 부서별 예산 소진 & 가점유율 ({usagePercent}%)
          </span>
          <span className="text-indigo-600 dark:text-indigo-400 font-mono">
            {totalUsed.toLocaleString()}원 / {totalLimit.toLocaleString()}원
          </span>
        </div>

        {/* 게이지 바 */}
        <div className="w-full h-4 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden flex">
          <div style={{ width: `${(budgetData.actual / totalLimit) * 100}%` }} className="bg-indigo-600 h-full" title="확정 집행 (Actual)" />
          <div style={{ width: `${(budgetData.commitment / totalLimit) * 100}%` }} className="bg-purple-500 h-full animate-pulse" title="가점유 (Commitment)" />
        </div>

        <div className="flex justify-between text-[11px] text-neutral-500 pt-1 font-medium">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-indigo-600 inline-block" /> 확정집행(Actual): {budgetData.actual.toLocaleString()}원</span>
            <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-purple-500 inline-block" /> 가점유(Commitment): {budgetData.commitment.toLocaleString()}원</span>
          </div>
          <span>이월금 반영: +{budgetData.carriedOver.toLocaleString()}원</span>
        </div>
      </div>

      {/* 2. 다통화 Aging 차트 & K-IFRS 대손충당금 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
          <h3 className="font-bold text-sm flex items-center gap-1.5">
            <DollarSign className="w-4 h-4 text-emerald-500" /> 다통화 채권(AR) 마감 환율 평가
          </h3>
          <div className="space-y-2">
            {sampleInvoices.map((inv) => (
              <div key={inv.invoice_id} className="p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex justify-between items-center">
                <div>
                  <span className="font-bold text-neutral-900 dark:text-neutral-100">{inv.client_name}</span>
                  <p className="text-[11px] text-neutral-400 font-mono">{inv.invoice_id} ({inv.currency})</p>
                </div>
                <span className="font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {inv.amount_foreign.toLocaleString()} {inv.currency}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-3 shadow-xs">
          <h3 className="font-bold text-sm flex items-center gap-1.5 text-rose-600 dark:text-rose-400">
            <ShieldAlert className="w-4 h-4" /> K-IFRS 대손충당금 추산 (Aging 30/60/90)
          </h3>
          <div className="p-4 bg-rose-50/60 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 rounded-xl space-y-2 text-rose-900 dark:text-rose-200">
            <div className="flex justify-between font-bold text-xs">
              <span>총 채권 평가액:</span>
              <span className="font-mono">{Math.round(agingSummary.total_krw).toLocaleString()}원</span>
            </div>
            <div className="flex justify-between font-bold text-xs pt-1 border-t border-rose-200 dark:border-rose-900/40">
              <span>필요 대손충당금:</span>
              <span className="font-mono text-rose-600 dark:text-rose-400">{Math.round(agingSummary.bad_debt_allowance_krw).toLocaleString()}원</span>
            </div>
            <p className="text-[10px] text-neutral-500 dark:text-neutral-400 pt-1">
              * 90일 초과 채권 충당률 50% 및 환률 평가 반영
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

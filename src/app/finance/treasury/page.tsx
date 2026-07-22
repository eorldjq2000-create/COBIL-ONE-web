"use client";

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { TrendingUp, TrendingDown, DollarSign, Plus, AlertCircle } from "lucide-react";
import { TreasuryAlert } from '@/components/finance/TreasuryAlert';
import { useLanguage } from "@/contexts/LanguageContext";
import { useTreasuryFlows } from "@/hooks/useTreasuryFlows";
import TreasuryModal from "@/components/finance/TreasuryModal";

export default function TreasuryDashboardPage() {
  const { t, formatCurrency } = useLanguage();
  const {
    flows,
    loading,
    totalIn,
    totalOut,
    currentBalance,
    isModalOpen,
    setIsModalOpen,
    flowType,
    setFlowType,
    amount,
    setAmount,
    category,
    setCategory,
    memo,
    setMemo,
    isSubmitting,
    handleCreateCashFlow
  } = useTreasuryFlows();

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900 dark:text-white flex items-center gap-2">
            <DollarSign className="h-6 w-6 text-green-500" />{t('일일 자금 수지 대시보드 (Treasury)')}
          </h1>
          <p className="text-sm text-gray-500 mt-1">{t('실시간 입출금 내역 및 가용 자금 유동성 통합 모니터링')}</p>
        </div>
        <button onClick={() => setIsModalOpen(true)} className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow transition">
          <Plus className="w-4 h-4" />{t('입출금 내역 등록')}
        </button>
      </div>

      <TreasuryAlert />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-gray-500">{t('현재 총 가용 자금')}</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-gray-900 dark:text-white font-mono">{formatCurrency ? formatCurrency(currentBalance) : `₩${currentBalance.toLocaleString()}`}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-green-500 flex items-center gap-1"><TrendingUp className="h-4 w-4" />{t('총 수금(입금) 합계')}</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-green-600 font-mono">{formatCurrency ? formatCurrency(totalIn) : `₩${totalIn.toLocaleString()}`}</div></CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm font-medium text-red-500 flex items-center gap-1"><TrendingDown className="h-4 w-4" />{t('총 지출(출금) 합계')}</CardTitle></CardHeader>
          <CardContent><div className="text-3xl font-bold text-red-600 font-mono">{formatCurrency ? formatCurrency(totalOut) : `₩${totalOut.toLocaleString()}`}</div></CardContent>
        </Card>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
        <h3 className="font-extrabold text-base text-neutral-900 dark:text-white border-b border-neutral-200 dark:border-neutral-800 pb-4">{t('실시간 입출금 수지 내역')}</h3>
        {loading ? (
          <div className="space-y-3 py-4"><div className="h-14 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" /></div>
        ) : flows.length === 0 ? (
          <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
            <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
            <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('등록된 자금 수지 내역이 없습니다.')}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
                  <th className="py-2.5 px-3">{t('일자')}</th>
                  <th className="py-2.5 px-3">{t('구분')}</th>
                  <th className="py-2.5 px-3">{t('분류')}</th>
                  <th className="py-2.5 px-3">{t('메모/적요')}</th>
                  <th className="py-2.5 px-3 text-right">{t('금액')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                {flows.map((f) => (
                  <tr key={f.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                    <td className="py-3 px-3 text-neutral-500">{f.date}</td>
                    <td className="py-3 px-3">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-black ${f.type === "IN" ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"}`}>
                        {f.type === "IN" ? t('입금') : t('출금')}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{f.category}</td>
                    <td className="py-3 px-3 text-neutral-600 dark:text-neutral-400">{f.memo || "-"}</td>
                    <td className={`py-3 px-3 text-right font-black ${f.type === "IN" ? "text-emerald-600" : "text-rose-600"}`}>
                      {f.type === "IN" ? "+" : "-"}{formatCurrency ? formatCurrency(f.amount) : `₩${f.amount.toLocaleString()}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <TreasuryModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleCreateCashFlow}
        flowType={flowType}
        setFlowType={setFlowType}
        amount={amount}
        setAmount={setAmount}
        category={category}
        setCategory={setCategory}
        memo={memo}
        setMemo={setMemo}
        isSubmitting={isSubmitting}
      />
    </div>
  );
}

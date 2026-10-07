'use client';

import React from 'react';
import { ArrowLeft, RefreshCw, Sparkles, PencilLine, AlertCircle } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from '@/contexts/AuthContext';
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { useTaxFinance } from '@/hooks/useTaxFinance';
import TaxModal from '@/components/finance/TaxModal';
import ManualCardModal from '@/components/finance/ManualCardModal';

export default function TaxFinanceContent() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const canWriteFinance = hasPermission(appUser, 'canWriteFinance');
  const {
    activeTab, setActiveTab, taxInvoices, cardLogs, loading, isScraping,
    isModalOpen, setIsModalOpen, isManualCardModalOpen, setIsManualCardModalOpen,
    isPopbillEnabled, isCodefCardEnabled, invoiceType, setInvoiceType,
    client, setClient, supplyAmount, setSupplyAmount, isSubmitting,
    handleCreateTaxInvoice, handleRunScraping, handleOpenCardManual,
    salesTax, purchaseTax, estimatedVatPayable
  } = useTaxFinance();

  return (
    <div className="p-8 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/finance" className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition">
            <ArrowLeft className="w-6 h-6 text-neutral-500" />
          </Link>
          <div>
            <h1 className="text-3xl font-black text-neutral-900 dark:text-white">{t('금융 & 세무 통합 통제 센터')}</h1>
            <p className="text-sm text-neutral-500 mt-1">{t('세금계산서 발행 기록과 법인카드 승인내역(CODEF) 동기화 · 국세청 전송은 외부 발행 서비스에서 진행')}</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button 
            onClick={() => setIsModalOpen(true)} 
            className={`flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-bold text-xs shadow transition ${
              isPopbillEnabled 
                ? 'bg-blue-600 hover:bg-blue-700 text-white' 
                : 'bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-100 dark:hover:bg-white text-white dark:text-neutral-900'
            }`}
          >
            {isPopbillEnabled ? (
              <Sparkles className="w-4 h-4 text-yellow-300" />
            ) : (
              <PencilLine className="w-4 h-4" />
            )}
            {t('세금계산서 대장 등록 (국세청 미전송)')}
          </button>
          {isPopbillEnabled && (
            <span className="text-[11px] text-neutral-400">
              {t('팝빌 자동 발행 준비 중')}
            </span>
          )}
          {(isCodefCardEnabled || canWriteFinance) && (
            <button 
              onClick={isCodefCardEnabled ? handleRunScraping : handleOpenCardManual} 
              disabled={isScraping} 
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs shadow transition disabled:opacity-50 ${
                isCodefCardEnabled
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  : 'bg-neutral-800 hover:bg-neutral-900 dark:bg-neutral-100 dark:hover:bg-white text-white dark:text-neutral-900'
              }`}
            >
              {isCodefCardEnabled ? (
                <><RefreshCw className={`w-4 h-4 ${isScraping ? 'animate-spin' : ''}`} />{t('CODEF 실시간 스크래핑')}</>
              ) : (
                <><PencilLine className="w-4 h-4" />{t('법인카드 내역 수동 등록')}</>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm">
          <p className="text-xs text-neutral-400 font-bold">{t('매출 세액 (예상 수금)')}</p>
          <h3 className="text-2xl font-black text-blue-600 font-mono mt-1">{formatCurrency(salesTax)}</h3>
        </div>
        <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm">
          <p className="text-xs text-neutral-400 font-bold">{t('매입 세액 (공제 대상)')}</p>
          <h3 className="text-2xl font-black text-purple-600 font-mono mt-1">{formatCurrency(purchaseTax)}</h3>
        </div>
        <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm">
          <p className="text-xs text-neutral-400 font-bold">{t('추정 납부 부가가치세')}</p>
          <h3 className="text-2xl font-black text-emerald-600 font-mono mt-1">{formatCurrency(estimatedVatPayable)}</h3>
        </div>
      </div>

      <div className="flex border-b border-neutral-200 dark:border-neutral-800 gap-4">
        <button onClick={() => setActiveTab('vat')} className={`pb-3 font-extrabold text-sm border-b-2 transition ${activeTab === 'vat' ? 'border-blue-600 text-blue-600' : 'border-transparent text-neutral-400'}`}>
          {t('세금계산서 발행대장')} ({taxInvoices.length})
        </button>
        <button onClick={() => setActiveTab('scraping')} className={`pb-3 font-extrabold text-sm border-b-2 transition ${activeTab === 'scraping' ? 'border-blue-600 text-blue-600' : 'border-transparent text-neutral-400'}`}>
          {t('법인카드 승인내역(CODEF)')} ({cardLogs.length})
        </button>
      </div>

      {activeTab === 'vat' ? (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
          {loading ? <div className="h-16 bg-neutral-100 dark:bg-neutral-800 rounded-xl animate-pulse" /> : taxInvoices.length === 0 ? (
            <div className="p-8 text-center bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-dashed border-neutral-300 dark:border-neutral-800 space-y-3">
              <AlertCircle className="w-10 h-10 text-neutral-400 mx-auto" />
              <p className="text-sm font-bold text-neutral-700 dark:text-neutral-300">{t('등록된 세금계산서 발행 기록이 없습니다.')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[550px] text-left text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
                    <th className="py-2.5 px-3">{t('승인번호')}</th>
                    <th className="py-2.5 px-3">{t('구분')}</th>
                    <th className="py-2.5 px-3">{t('거래처명')}</th>
                    <th className="py-2.5 px-3 text-right">{t('공급가액')}</th>
                    <th className="py-2.5 px-3 text-right">{t('세액(10%)')}</th>
                    <th className="py-2.5 px-3 text-center">{t('상태')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                  {taxInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{inv.app_no}</td>
                      <td className="py-3 px-3">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-black ${
                          inv.type === '매출' ? 'bg-blue-100 text-blue-700' : 'bg-purple-100 text-purple-700'
                        }`}>
                          {inv.type}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-bold">{inv.client}</td>
                      <td className="py-3 px-3 text-right">{formatCurrency(inv.supply_amount)}</td>
                      <td className="py-3 px-3 text-right font-bold text-blue-600">{formatCurrency(inv.tax_amount)}</td>
                      <td className="py-3 px-3 text-center">
                        <span className={`px-2 py-0.5 rounded text-[11px] font-black ${
                          inv.status === 'ISSUE_PENDING'
                            ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        }`}>
                          {inv.status === 'ISSUE_PENDING' ? t('국세청 미전송(내부 기록)') : inv.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[550px] text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-400 font-extrabold uppercase">
                  <th className="py-2.5 px-3">{t('승인일시')}</th>
                  <th className="py-2.5 px-3">{t('가맹점명')}</th>
                  <th className="py-2.5 px-3 text-right">{t('승인금액')}</th>
                  <th className="py-2.5 px-3 text-center">{t('세무 분류')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800 font-mono">
                {cardLogs.map((card) => (
                  <tr key={card.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                    <td className="py-3 px-3 text-neutral-500">{card.approved_at}</td>
                    <td className="py-3 px-3 font-bold text-neutral-900 dark:text-white">{card.merchant_name}</td>
                    <td className="py-3 px-3 text-right font-bold">{formatCurrency(card.amount)}</td>
                    <td className="py-3 px-3 text-center">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-black ${card.deductibleStatus === 'DEDUCTIBLE' ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}`}>
                        {card.categoryRecommendation}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <TaxModal
        isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} onSubmit={handleCreateTaxInvoice}
        invoiceType={invoiceType} setInvoiceType={setInvoiceType} client={client} setClient={setClient}
        supplyAmount={supplyAmount} setSupplyAmount={setSupplyAmount} isSubmitting={isSubmitting}
      />
      
      <ManualCardModal
        isOpen={isManualCardModalOpen} onClose={() => setIsManualCardModalOpen(false)}
      />
    </div>
  );
}

'use client';

import React from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Calculator, Download, RefreshCw, AlertTriangle, Users } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useYearEnd } from '@/hooks/hr/useYearEnd';
import SettlementTable from './SettlementTable';
import DeductionForm from './DeductionForm';
import ReceiptView from './ReceiptView';
import { shouldShowUnverifiedBanner, getUnverifiedDisclaimer } from './yearEndView.logic';
import WithholdingEntry from '../../insurances/filing/WithholdingEntry';

export default function YearEndContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t, formatCurrency } = useLanguage();

  const {
    year,
    setYear,
    settlements,
    isLoading,
    isRunning,
    isExporting,
    activeItem,
    setActiveItem,
    deductionModalOpen,
    setDeductionModalOpen,
    receiptModalOpen,
    setReceiptModalOpen,
    receiptData,
    isReceiptLoading,
    loadSettlements,
    runSettlement,
    saveDeductions,
    confirmSettlementAction,
    openReceiptModal,
    exportStatementExcel,
  } = useYearEnd(2026);

  const showUnverified = shouldShowUnverifiedBanner(false);

  const totalEmployees = settlements.length;
  const refundCount = settlements.filter((s) => s.computed.settlement < 0).length;
  const additionalCount = settlements.filter((s) => s.computed.settlement > 0).length;
  const totalSettlementAmount = settlements.reduce((sum, s) => sum + s.computed.settlement, 0);

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
      {showUnverified && (
        <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-center justify-between text-xs text-amber-700 dark:text-amber-400 font-bold shadow-sm">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>{getUnverifiedDisclaimer()} — 2026.1-draft (layoutVerified: false)</span>
          </div>
          <span className="text-[11px] font-normal hidden sm:inline text-amber-600/80">
            {t('국세청 공식 서식 연동 전 단계로 참고 목적으로만 열람하십시오.')}
          </span>
        </div>
      )}

      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href={`/${lang}/dashboard`} className="p-2.5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold">{t('연말정산 정밀 관리')}</h1>
              <span className="px-2.5 py-0.5 bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold text-xs rounded-full border border-blue-500/20">
                {year} {t('년 귀속')}
              </span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              {t('연간 급여대장 집계, 소득·세액 공제 반영 및 근로소득 원천징수영수증·지급명세서 산출')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <select
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs font-bold outline-none"
          >
            {[2026, 2025, 2024].map((y) => (
              <option key={y} value={y}>{y} {t('년도')}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => loadSettlements(year)}
            disabled={isLoading}
            className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100 text-xs font-bold flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            {t('새로고침')}
          </button>
          <button
            type="button"
            onClick={exportStatementExcel}
            disabled={isExporting || settlements.length === 0}
            className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {isExporting ? t('다운로드 중...') : t('지급명세서 (XLSX)')}
          </button>
          <button
            type="button"
            onClick={runSettlement}
            disabled={isRunning}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 disabled:opacity-50 shadow-sm"
          >
            <Calculator className="w-3.5 h-3.5" />
            {isRunning ? t('정산 집계 중...') : t('정산 실행')}
          </button>
          <WithholdingEntry year={year} settlements={settlements} lang={lang} />
        </div>
      </header>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs font-bold">
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-1">
          <span className="text-neutral-400 flex items-center gap-1">
            <Users className="w-3.5 h-3.5" />
            {t('정산 대상 직원')}
          </span>
          <div className="text-base font-extrabold text-neutral-900 dark:text-neutral-100">{totalEmployees}명</div>
        </div>
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-1">
          <span className="text-neutral-400">{t('환급 대상 (인원)')}</span>
          <div className="text-base text-emerald-600">{refundCount}명</div>
        </div>
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-1">
          <span className="text-neutral-400">{t('추가징수 대상 (인원)')}</span>
          <div className="text-base text-rose-600">{additionalCount}명</div>
        </div>
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-1">
          <span className="text-neutral-400">{t('순 차감징수 총액')}</span>
          <div className={`text-base ${totalSettlementAmount > 0 ? 'text-rose-600' : totalSettlementAmount < 0 ? 'text-emerald-600' : 'text-neutral-500'}`}>
            {formatCurrency(totalSettlementAmount)}
          </div>
        </div>
      </div>

      <SettlementTable
        items={settlements}
        onOpenDeduction={(item) => {
          setActiveItem(item);
          setDeductionModalOpen(true);
        }}
        onOpenReceipt={openReceiptModal}
        onConfirm={confirmSettlementAction}
      />

      {activeItem && (
        <DeductionForm
          isOpen={deductionModalOpen}
          onClose={() => {
            setDeductionModalOpen(false);
            setActiveItem(null);
          }}
          employeeName={activeItem.employee_name}
          initialDependents={activeItem.annual?.dependents_count ?? 1}
          initialChildren={activeItem.annual?.children_8_20 ?? 0}
          onSave={async (inputs) => {
            return await saveDeductions(activeItem.uid, inputs);
          }}
        />
      )}

      <ReceiptView
        isOpen={receiptModalOpen}
        onClose={() => setReceiptModalOpen(false)}
        receipt={receiptData}
        isLoading={isReceiptLoading}
      />
    </div>
  );
}

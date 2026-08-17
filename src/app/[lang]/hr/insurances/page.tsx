'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Calculator, Shield, DollarSign, PieChart } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { calculateDeductions } from '@/lib/insuranceCalculator';

export default function HrInsurancesPage() {
  const { t, formatCurrency } = useLanguage();
  const { appUser } = useAuth();
  const [salaryInput, setSalaryInput] = useState('3500000');

  const calc = calculateDeductions(Number(salaryInput) || 0);

  return (
    <SubscriptionGuard moduleId="hr">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
              <ArrowLeft className="w-5 h-5" />
            </Link>
            <div>
              <h1 className="text-xl font-bold">{t('4대 보험 정밀 계산기 & 급여 공제')}</h1>
              <p className="text-xs text-neutral-400">{t('2026년 법정 요율, 장기요양(건강보험*12.95%) 및 실수령액 산출')}</p>
            </div>
          </div>
          <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 font-bold text-xs rounded-full border border-emerald-500/20">{t('2026 법정 요율')}</span>
        </header>

        <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
          <label htmlFor="page-input-1" className="block text-xs font-bold text-neutral-400">{t('월 과세 급여 입력 (원)')}</label>
          <input id="page-input-1"
            type="number"
            value={salaryInput}
            onChange={e => setSalaryInput(e.target.value)}
            className="w-full p-4 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-lg font-black text-blue-600 dark:text-blue-400 outline-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs font-bold">
          <div className="p-4 bg-white dark:bg-neutral-900 border rounded-2xl space-y-1">
            <span className="text-neutral-400">{t('근로자 총 공제액')}</span>
            <div className="text-base text-red-500">{formatCurrency(calc.totalWorkerDeductions)}</div>
          </div>
          <div className="p-4 bg-white dark:bg-neutral-900 border rounded-2xl space-y-1">
            <span className="text-neutral-400">{t('예상 실수령액')}</span>
            <div className="text-base text-emerald-500">{formatCurrency(calc.takeHomePay)}</div>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-3 text-xs">
          <h3 className="font-bold text-sm text-neutral-800 dark:text-neutral-200 border-b border-neutral-100 dark:border-neutral-800 pb-2">{t('세부 공제 항목 명세')}</h3>

          <div className="space-y-2.5">
            <div className="flex justify-between items-center">
              <span>{t('국민연금 (근로자 4.5% / 상·하한 제한)')}</span>
              <span className="font-bold">{formatCurrency(calc.nationalPension)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t('건강보험 (근로자 3.545%)')}</span>
              <span className="font-bold">{formatCurrency(calc.healthInsurance)}</span>
            </div>
            <div className="flex justify-between items-center text-blue-500 font-bold">
              <span>{t('장기요양보험 (건강보험료 * 12.95%)')}</span>
              <span>{formatCurrency(calc.longTermCare)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t('고용보험 (근로자 0.9% / 사업주 0.25%)')}</span>
              <span className="font-bold">{formatCurrency(calc.employmentInsuranceWorker)} <span className="text-[10px] text-neutral-400">({t('사업주')}: {formatCurrency(calc.employmentInsuranceEmployer)})</span></span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t('근로소득세 (간이세액표 약식)')}</span>
              <span className="font-bold">{formatCurrency(calc.incomeTax)}</span>
            </div>
            <div className="flex justify-between items-center">
              <span>{t('지방소득세 (소득세의 10%)')}</span>
              <span className="font-bold">{formatCurrency(calc.localIncomeTax)}</span>
            </div>
          </div>
        </div>
      </div>
    </SubscriptionGuard>
  );
}

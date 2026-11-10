"use client";

import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

interface CifInsurancePanelProps {
  onboardDate?: string;
}

export function CifInsurancePanel({ onboardDate = '2026-07-01' }: CifInsurancePanelProps) {
  const { t } = useLanguage();
  const [invoiceAmount, setInvoiceAmount] = useState('10000');
  const [insuranceAmount, setInsuranceAmount] = useState('11000');
  const [coverEffectiveDate, setCoverEffectiveDate] = useState('2026-06-30');
  const [insuranceResult, setInsuranceResult] = useState('');
  const [apiLoading, setApiLoading] = useState(false);

  const handleVerifyCifInsurance = () => {
    setApiLoading(true);
    setInsuranceResult('');

    try {
      const inv = Number(invoiceAmount);
      const ins = Number(insuranceAmount);

      if (isNaN(inv) || inv <= 0 || isNaN(ins) || ins <= 0) {
        setInsuranceResult(t('🚨 검증 안내: 송장 가액과 보험 가액을 올바른 숫자로 입력해 주세요.'));
        return;
      }

      // 최소 110% 부보 가이드 검증 (UCP 600 제28조 f항 ii호)
      const requiredIns = Math.round(inv * 110) / 100;
      const isRatioValid = Math.round(ins * 100) >= Math.round(inv * 110);

      // 보험 개시일 선적일 대조 (UCP 600 제28조 e항: 보험 개시일은 선적일보다 늦어서는 안 됨)
      const onboardTime = new Date(onboardDate).getTime();
      const effectiveTime = new Date(coverEffectiveDate).getTime();
      const isDateValid = effectiveTime <= onboardTime;

      if (isRatioValid && isDateValid) {
        setInsuranceResult(t('검증 통과: 110% 최소 부보 가이드 충족 및 선적일 이전 보험 효력 개시 통과.'));
      } else if (!isRatioValid) {
        setInsuranceResult(
          `${t('🚨 검증 안내: 부보율이 110% 미달입니다 (최소 필요:')} ${requiredIns} USD).`
        );
      } else {
        setInsuranceResult(t('🚨 검증 안내: 보험 효력 개시일은 선적일보다 늦을 수 없습니다.'));
      }
    } catch (err: any) {
      setInsuranceResult(err?.message ? `${t('검증에 실패했습니다:')} ${err.message}` : t('검증에 실패했습니다.'));
    } finally {
      setApiLoading(false);
    }
  };

  return (
    <div className="p-4 border border-gray-100 dark:border-neutral-800 rounded-lg space-y-3">
      <h3 className="text-xs font-bold text-gray-850 dark:text-neutral-200 flex items-center gap-1.5">
        <ShieldAlert className="w-4 h-4 text-indigo-600" /> {t('CIF 적하보험 110% 부보 검증')}
      </h3>
      <div className="grid grid-cols-2 gap-2 text-[10px]">
        <div>
          <span className="text-gray-400">{t('송장 가액 (USD)')}</span>
          <input
            type="number"
            className="w-full border p-1 rounded bg-transparent mt-0.5"
            value={invoiceAmount}
            onChange={(e) => setInvoiceAmount(e.target.value)}
          />
        </div>
        <div>
          <span className="text-gray-400">{t('보험 가액 (USD)')}</span>
          <input
            type="number"
            className="w-full border p-1 rounded bg-transparent mt-0.5"
            value={insuranceAmount}
            onChange={(e) => setInsuranceAmount(e.target.value)}
          />
        </div>
      </div>
      <button
        onClick={handleVerifyCifInsurance}
        disabled={apiLoading}
        className="w-full py-1.5 bg-indigo-600 text-white rounded text-[10px] font-bold cursor-pointer disabled:opacity-50"
      >
        {t('적하보험 적합성 검증')}
      </button>
      {insuranceResult && (
        <p className="text-[10px] text-indigo-650 dark:text-indigo-400 font-semibold leading-relaxed">
          {insuranceResult}
        </p>
      )}
    </div>
  );
}

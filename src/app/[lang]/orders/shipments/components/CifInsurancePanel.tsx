"use client";

import React, { useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';

interface CifInsurancePanelProps {
  onboardDate?: string;
}

export function CifInsurancePanel({ onboardDate = '2026-07-01' }: CifInsurancePanelProps) {
  const { t } = useLanguage();
  const { currentUser } = useAuth();
  const [invoiceAmount, setInvoiceAmount] = useState('10000');
  const [insuranceAmount, setInsuranceAmount] = useState('11000');
  const [coverEffectiveDate, setCoverEffectiveDate] = useState('2026-06-30');
  const [insuranceResult, setInsuranceResult] = useState('');
  const [apiLoading, setApiLoading] = useState(false);

  const handleVerifyCifInsurance = async () => {
    if (!currentUser) {
      setInsuranceResult('로그인이 필요합니다');
      return;
    }

    setApiLoading(true);
    setInsuranceResult('');

    try {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/trade', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'VERIFY_CIF_INSURANCE',
          payload: {
            invoiceAmount: Number(invoiceAmount),
            insuranceAmount: Number(insuranceAmount),
            onboardDate,
            coverEffectiveDate,
          },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setInsuranceResult('검증 통과: 110% 최소 부보 가이드 충족 및 선적일 이전 보험 효력 개시 통과.');
        } else {
          setInsuranceResult(`🚨 검증 안내: ${data.errorMsg || '적하보험 요율 재검토 필요'}`);
        }
      } else if (res.status === 401) {
        setInsuranceResult('로그인이 필요합니다');
      } else {
        const data = await res.json().catch(() => null);
        setInsuranceResult(data?.error ? `검증 실패: ${data.error}` : '검증에 실패했습니다.');
      }
    } catch (err: any) {
      setInsuranceResult(err?.message ? `검증에 실패했습니다: ${err.message}` : '검증에 실패했습니다.');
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

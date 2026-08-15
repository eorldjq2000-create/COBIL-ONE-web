"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { UcpCompliancePanel } from './UcpCompliancePanel';
import { CifInsurancePanel } from './CifInsurancePanel';
import { SwiftLcPanel } from './SwiftLcPanel';

export function TradeComplianceEngine() {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-6">
      <div>
        <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
          {t('🛡️ 무역·신용장·통관 컴플라이언스 엔진 (V18.2)')}
        </h2>
        <p className="text-[11px] text-gray-400 mt-0.5">
          {t('UCP 600 신용장 통지 규칙 및 CIF/CIP 보험 부보 조건 통제 패널')}
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <UcpCompliancePanel />
        <CifInsurancePanel />
        <SwiftLcPanel />
      </div>
    </div>
  );
}

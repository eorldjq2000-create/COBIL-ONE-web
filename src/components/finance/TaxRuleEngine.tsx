"use client";

import React, { useState } from 'react';
import { Landmark, Receipt, ChevronDown, ChevronUp, ShieldCheck, CheckCircle2, FileText } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import TaxRuleCalculators from "./tax-rule/TaxRuleCalculators";

export default function TaxRuleEngine() {
  const { t } = useLanguage();
  const [isRuleEngineOpen, setIsRuleEngineOpen] = useState(false);

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <Landmark className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-neutral-900 dark:text-white">{t('스마트 세무 & 지출 대시보드')}</h1>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {t('지점별 지출 캘린더, 세세한 증빙 조회 및 2026 차세대 세무 가산세 룰 엔진 모니터링')}
              </p>
            </div>
          </div>

          <button
            onClick={() => setIsRuleEngineOpen(!isRuleEngineOpen)}
            className="flex items-center gap-2 px-4 py-2.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-800 dark:text-neutral-200 font-bold text-xs rounded-xl transition shrink-0"
          >
            <ShieldCheck className="w-4 h-4 text-indigo-500" />
            <span>{isRuleEngineOpen ? t('세무 룰 엔진 접기') : t('2026 세무 가산세 룰 엔진 열기')}</span>
            {isRuleEngineOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
          <div className="p-4 bg-indigo-50/50 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/50 rounded-xl flex items-center justify-between">
            <div>
              <span className="text-[11px] text-indigo-600 dark:text-indigo-400 font-bold block">{t('당월 예상 부가가치세 (VAT)')}</span>
              <span className="text-xl font-black text-neutral-900 dark:text-white mt-1 block">0원</span>
            </div>
            <Receipt className="w-6 h-6 text-indigo-500" />
          </div>

          <div className="p-4 bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/50 rounded-xl flex items-center justify-between">
            <div>
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold block">{t('원천세 신고 대상 총액')}</span>
              <span className="text-xl font-black text-neutral-900 dark:text-white mt-1 block">0원</span>
            </div>
            <FileText className="w-6 h-6 text-emerald-500" />
          </div>

          <div className="p-4 bg-purple-50/50 dark:bg-purple-950/30 border border-purple-100 dark:border-purple-900/50 rounded-xl flex items-center justify-between">
            <div>
              <span className="text-[11px] text-purple-600 dark:text-purple-400 font-bold block">{t('세무 가산세 리스크')}</span>
              <span className="text-xl font-black text-neutral-500 dark:text-neutral-400 mt-1 block">-</span>
            </div>
            <CheckCircle2 className="w-6 h-6 text-purple-500" />
          </div>
        </div>
      </div>

      {isRuleEngineOpen && <TaxRuleCalculators />}
    </div>
  );
}

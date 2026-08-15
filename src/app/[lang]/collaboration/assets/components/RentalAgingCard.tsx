"use client";

import React, { useState } from "react";
import { useRentalAging, ContractType } from "@/hooks/useRentalAging";
import { useLanguage } from "@/contexts/LanguageContext";

export function RentalAgingCard() {
  const { t } = useLanguage();
  const [billingDate, setBillingDate] = useState("2025-01-15");
  const [contractType, setContractType] = useState<ContractType>("PeriodicRent");
  const [demandDate, setDemandDate] = useState("");

  const { ageDays, expirationLimit, isExpired, demandRemainingDays, demandProgress } = useRentalAging({
    billingDate,
    contractType,
    demandSentDate: demandDate || undefined,
  });

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-6 shadow-sm space-y-4">
      <h2 className="text-sm font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
        📅 단기·정기 대여 소멸시효 계산기 (민법 제163/164조)
      </h2>
      
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
        <div>
          <span className="text-gray-400">{t('assets.billingDate')}</span>
          <input
            type="date"
            className="w-full border p-2 rounded bg-transparent mt-1"
            value={billingDate}
            onChange={(e) => setBillingDate(e.target.value)}
          />
        </div>
        <div>
          <span className="text-gray-400">대여 계약유형</span>
          <select
            className="w-full border p-2 rounded bg-transparent text-gray-900 dark:text-white mt-1"
            value={contractType}
            onChange={(e) => setContractType(e.target.value as ContractType)}
          >
            <option value="SimpleRent">단기대여 (1년 시효)</option>
            <option value="PeriodicRent">정기대여 (3년 시효)</option>
            <option value="FinancialLease">금융리스 (5년 시효)</option>
          </select>
        </div>
        <div>
          <span className="text-gray-400">최고 송달일 (선택)</span>
          <input
            type="date"
            className="w-full border p-2 rounded bg-transparent mt-1"
            value={demandDate}
            onChange={(e) => setDemandDate(e.target.value)}
          />
        </div>
      </div>

      <div className="p-4 bg-neutral-50 dark:bg-neutral-850/50 rounded-xl space-y-2 text-xs">
        <p>• 경과일수: <strong className="text-indigo-650">{ageDays}일</strong> / 법정 소멸시효 기한: <strong>{expirationLimit}일</strong></p>
        <p>• 시효 만료 여부: {isExpired ? <span className="text-red-500 font-bold">⚠️ 소멸시효 경과(채권 소멸 위험)</span> : <span className="text-green-500 font-bold">정상 (시효 유효)</span>}</p>
        {demandRemainingDays !== null && (
          <div className="border-t pt-2 mt-2 space-y-1">
            <p>• 최고(催告) 후 재판상 청구 기한 카운트다운 (180일): <strong className="text-red-500">{demandRemainingDays}일 남음</strong></p>
            <div className="w-full bg-gray-200 rounded-full h-1.5 dark:bg-neutral-800">
              <div className="bg-indigo-600 h-1.5 rounded-full" style={{ width: `${demandProgress}%` }}></div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

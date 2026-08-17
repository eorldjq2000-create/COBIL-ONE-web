"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface AlbaTaxAndPeriodFieldsProps {
  taxType: string;
  setTaxType: (val: string) => void;
  month: string;
  setMonth: (val: string) => void;
  bonus: string;
  setBonus: (val: string) => void;
}

export function AlbaTaxAndPeriodFields({
  taxType,
  setTaxType,
  month,
  setMonth,
  bonus,
  setBonus,
}: AlbaTaxAndPeriodFieldsProps) {
  const { t } = useLanguage();

  return (
    <>
      {/* 원천징수/귀속월 */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="albataxandperiodfields-select-1" className="text-xs text-gray-500">
            {t("원천징수/공제 선택")}
          </label>
          <select id="albataxandperiodfields-select-1"
            value={taxType}
            onChange={(e) => setTaxType(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white font-bold"
          >
            <option value="FREELANCER_3_3">{t("3.3% 사업소득세")}</option>
            <option value="FOUR_INSURANCES">{t("4대보험 요율 적용")}</option>
            <option value="NONE">{t("공제 없음 (100% 지급)")}</option>
          </select>
        </div>
        <div>
          <label htmlFor="albataxandperiodfields-input-2" className="text-xs text-gray-500">{t("정산 귀속월 *")}</label>
          <input id="albataxandperiodfields-input-2"
            type="month"
            required
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white font-semibold"
          />
        </div>
      </div>

      {/* 추가 수당 */}
      <div>
        <label htmlFor="albataxandperiodfields-input-3" className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("기타 성과금 / 추가수당")}
        </label>
        <input id="albataxandperiodfields-input-3"
          type="number"
          value={bonus}
          onChange={(e) => setBonus(e.target.value)}
          placeholder={t("추가 수당 입력 (선택)")}
          className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
        />
      </div>
    </>
  );
}

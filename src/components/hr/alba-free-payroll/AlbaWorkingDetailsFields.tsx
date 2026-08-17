"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface AlbaWorkingDetailsFieldsProps {
  payCalcType: string;
  setPayCalcType: (val: string) => void;
  wageRate: string;
  setWageRate: (val: string) => void;
  jobStartDate: string;
  setJobStartDate: (val: string) => void;
  jobEndDate: string;
  setJobEndDate: (val: string) => void;
  workingDays: string;
  setWorkingDays: (val: string) => void;
  totalWorkingHours: string;
  setTotalWorkingHours: (val: string) => void;
}

export function AlbaWorkingDetailsFields({
  payCalcType,
  setPayCalcType,
  wageRate,
  setWageRate,
  jobStartDate,
  setJobStartDate,
  jobEndDate,
  setJobEndDate,
  workingDays,
  setWorkingDays,
  totalWorkingHours,
  setTotalWorkingHours,
}: AlbaWorkingDetailsFieldsProps) {
  const { t } = useLanguage();

  return (
    <>
      {/* 정산 기준 선택 */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="albaworkingdetailsfields-select-1" className="text-xs text-gray-500">{t("정산 방식")}</label>
          <select id="albaworkingdetailsfields-select-1"
            value={payCalcType}
            onChange={(e) => setPayCalcType(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-gray-800 dark:text-white"
          >
            <option value="DAILY">{t("일당제 (근무일수 기준)")}</option>
            <option value="HOURLY">{t("시급제 (근무시간 기준)")}</option>
          </select>
        </div>
        <div>
          <label htmlFor="albaworkingdetailsfields-input-2" className="text-xs text-gray-500">
            {t("단가 (일당/시급) *")}
          </label>
          <input id="albaworkingdetailsfields-input-2"
            required
            type="number"
            value={wageRate}
            onChange={(e) => setWageRate(e.target.value)}
            placeholder={t("단가 금액 입력")}
            className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
          />
        </div>
      </div>

      {/* 기간 및 일수/시간 입력 */}
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="albaworkingdetailsfields-input-3" className="text-xs text-gray-500">{t("근무 시작일")}</label>
          <input id="albaworkingdetailsfields-input-3"
            type="date"
            value={jobStartDate}
            onChange={(e) => setJobStartDate(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
          />
        </div>
        <div>
          <label htmlFor="albaworkingdetailsfields-input-4" className="text-xs text-gray-500">{t("근무 종료일")}</label>
          <input id="albaworkingdetailsfields-input-4"
            type="date"
            value={jobEndDate}
            onChange={(e) => setJobEndDate(e.target.value)}
            className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="albaworkingdetailsfields-input-5" className="text-xs text-gray-500">{t("총 근무일수")}</label>
          <input id="albaworkingdetailsfields-input-5"
            type="number"
            disabled={!!(jobStartDate && jobEndDate)}
            value={workingDays}
            onChange={(e) => setWorkingDays(e.target.value)}
            placeholder={t("자동 계산 또는 입력")}
            className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-gray-50 dark:bg-neutral-800 text-gray-800 dark:text-white"
          />
        </div>
        <div>
          <label htmlFor="albaworkingdetailsfields-input-6" className="text-xs text-gray-500">
            {t("총 근무시간 (시급제 필수)")}
          </label>
          <input id="albaworkingdetailsfields-input-6"
            type="number"
            required={payCalcType === "HOURLY"}
            value={totalWorkingHours}
            onChange={(e) => setTotalWorkingHours(e.target.value)}
            placeholder={t("예: 24 (시간)")}
            className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
          />
        </div>
      </div>
    </>
  );
}

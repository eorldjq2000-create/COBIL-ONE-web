"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface AlbaPayrollSummaryCardProps {
  baseSalary: string;
  bonus: string;
  deduction: string;
  memo: string;
  setMemo: (val: string) => void;
  isSubmitting: boolean;
  onClose: () => void;
}

export function AlbaPayrollSummaryCard({
  baseSalary,
  bonus,
  deduction,
  memo,
  setMemo,
  isSubmitting,
  onClose,
}: AlbaPayrollSummaryCardProps) {
  const { t, formatCurrency } = useLanguage();

  const totalGross = Number(baseSalary) + Number(bonus || 0);
  const netAmount = totalGross - Number(deduction || 0);

  return (
    <>
      {/* 세전/세후 정산 정보 요약 */}
      <div className="grid grid-cols-2 gap-3 bg-gray-50 dark:bg-neutral-800/50 p-4 rounded-xl border border-gray-100 dark:border-neutral-800">
        <div>
          <span className="text-xs text-gray-500">
            {t("총 지급액 (세전):")}
          </span>
          <div className="text-base font-black text-gray-800 dark:text-gray-200 mt-0.5">
            {formatCurrency(totalGross)}
          </div>
        </div>
        <div>
          <span className="text-xs text-gray-500">
            {t("원천징수 공제액:")}
          </span>
          <div className="text-base font-black text-red-500 mt-0.5">
            -{formatCurrency(Number(deduction || 0))}
          </div>
        </div>
      </div>

      <div>
        <label htmlFor="albapayrollsummarycard-input-1" className="text-sm font-medium text-gray-700 dark:text-gray-300">
          {t("비고 (메모)")}
        </label>
        <input id="albapayrollsummarycard-input-1"
          type="text"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          placeholder={t("예: 강남점 주말 땜빵 근무")}
          className="w-full mt-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white"
        />
      </div>

      {baseSalary && (
        <div className="bg-indigo-50 dark:bg-indigo-950/40 rounded-xl p-4 text-center">
          <span className="text-xs text-indigo-700 dark:text-indigo-300 block mb-1">
            {t("실수령액 합계 (차인지급액)")}
          </span>
          <span className="text-xl font-black text-indigo-600 dark:text-indigo-400">
            {formatCurrency(netAmount)}
          </span>
        </div>
      )}

      <div className="flex gap-3 pt-2">
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="flex-1 py-2.5 border border-gray-300 dark:border-neutral-700 rounded-xl text-sm font-bold text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-neutral-800 transition disabled:opacity-50"
        >
          {t("취소")}
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-sm font-bold shadow-md shadow-indigo-500/20 transition disabled:opacity-50 flex items-center justify-center gap-2"
        >
          {isSubmitting ? t("등록 중...") : t("수당 등록")}
        </button>
      </div>
    </>
  );
}

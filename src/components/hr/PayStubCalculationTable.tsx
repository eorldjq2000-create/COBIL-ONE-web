"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface PayStubCalculationTableProps {
  isFive: boolean;
}

export function PayStubCalculationTable({ isFive }: PayStubCalculationTableProps) {
  const { t } = useLanguage();

  return (
    <div className="overflow-x-auto"><table className="w-full border-collapse border border-black text-sm text-center mb-4">
      <thead>
        <tr>
          <th className="border border-black bg-gray-200 p-2" colSpan={4}>
            {t("계산방법(산출식)")}
            {isFive === false && (
              <span className="text-red-600 font-bold ml-2">
                {t("(5인 미만 사업장: 가산수당 1.5배 미적용)")}
              </span>
            )}
          </th>
        </tr>
        <tr>
          <th className="border border-black bg-gray-100 p-2 w-[20%]">{t("항목")}</th>
          <th className="border border-black bg-gray-100 p-2 w-[30%]">{t("산출방법")}</th>
          <th className="border border-black bg-gray-100 p-2 w-[20%]">{t("항목")}</th>
          <th className="border border-black bg-gray-100 p-2 w-[30%]">{t("산출방법")}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className="border border-black p-2">{t("초과근로임금")}</td>
          <td className="border border-black p-2">
            {t("초과근로시간 * 통상시급")}
            {isFive ? " * 1.5" : ""}
          </td>
          <td className="border border-black p-2">{t("연장근로수당")}</td>
          <td className="border border-black p-2">
            {t("연장근로시간 * 통상시급")}
            {isFive ? " * 1.5" : ""}
          </td>
        </tr>
        <tr>
          <td className="border border-black p-2">{t("야간근로수당")}</td>
          <td className="border border-black p-2">
            {isFive ? "야간근로시간 * 통상시급 * 0.5" : "해당 없음 (5인미만)"}
          </td>
          <td className="border border-black p-2">{t("휴일근로수당")}</td>
          <td className="border border-black p-2">
            {t("휴일근로시간 * 통상시급")}
            {isFive ? " * 1.5" : ""}
          </td>
        </tr>
      </tbody>
    </table></div>
  );
}

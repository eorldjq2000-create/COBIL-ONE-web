"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface ApprovalDocInfoGridProps {
  requesterName?: string;
  approverName?: string;
  hasMultiLine?: boolean;
  amount?: number | null;
}

export default function ApprovalDocInfoGrid({
  requesterName,
  approverName,
  hasMultiLine,
  amount,
}: ApprovalDocInfoGridProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="grid grid-cols-2 gap-3 text-xs bg-gray-50 dark:bg-neutral-950 p-3.5 rounded-xl border border-gray-150 dark:border-neutral-800 font-bold print:bg-white print:border-slate-300">
      <div className="flex justify-between">
        <span className="text-gray-400">{t("기안자:") || "기안자:"}</span>
        <span className="text-gray-800 dark:text-white print:text-black">{requesterName}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-gray-400">{t("결재자:") || "결재자:"}</span>
        <span className="text-gray-800 dark:text-white print:text-black">
          {hasMultiLine ? t("다중 결재선 적용") || "다중 결재선 적용" : approverName}
        </span>
      </div>
      {amount && (
        <div className="col-span-2 flex justify-between border-t border-gray-200/50 dark:border-neutral-800 pt-2 mt-2 print:border-slate-300">
          <span className="text-gray-400">{t("청구 금액:") || "청구 금액:"}</span>
          <span className="font-mono text-sm text-indigo-600 dark:text-indigo-400 print:text-black">
            {formatCurrency(amount)}
          </span>
        </div>
      )}
    </div>
  );
}

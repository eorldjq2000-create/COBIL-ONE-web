"use client";

import React from "react";
import { Sparkles, FileText, AlertCircle, DollarSign } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface ApprovalAiBriefingCardProps {
  docTitle?: string;
  drafterName?: string;
  category?: string;
  amount?: number | string;
  aiSummary?: string;
  urgency?: "HIGH" | "NORMAL" | "LOW";
  onQuickApprove?: () => void;
}

export default function ApprovalAiBriefingCard({
  docTitle = "",
  drafterName = "",
  category = "지출결의",
  amount,
  aiSummary,
  urgency = "NORMAL",
  onQuickApprove
}: ApprovalAiBriefingCardProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="bg-gradient-to-br from-indigo-50/80 via-white to-purple-50/50 dark:from-indigo-950/30 dark:via-neutral-900 dark:to-purple-950/20 border border-indigo-100 dark:border-indigo-900/40 rounded-xl p-4 shadow-sm relative overflow-hidden">
      {/* AI 브리핑 배지 */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-1.5 px-2.5 py-1 bg-indigo-600 text-white rounded-full text-xs font-bold shadow-xs">
          <Sparkles className="w-3.5 h-3.5 animate-spin-slow" />
          {t('app.aiBriefingBadge') || "COBIL AI 결재 요약 브리핑"}
        </div>
        {urgency === "HIGH" && (
          <span className="flex items-center gap-1 text-[10px] font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-900">
            <AlertCircle className="w-3 h-3" /> {t('app.urgencyHigh') || "긴급 결재"}
          </span>
        )}
      </div>

      {/* 요약 컨텐츠 */}
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
            {docTitle || t('제목 없음')}
          </h3>
          {amount !== undefined && amount !== null && amount !== "" && (
            <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2 py-0.5 rounded border border-emerald-100 dark:border-emerald-900 flex items-center gap-0.5 shrink-0">
              <DollarSign className="w-3 h-3" />
              {typeof amount === "number" ? amount.toLocaleString() : amount} {t('원')}
            </span>
          )}
        </div>

        <p className="text-xs text-gray-600 dark:text-gray-300 bg-white/70 dark:bg-neutral-800/70 p-2.5 rounded-lg border border-indigo-50/50 dark:border-neutral-800 leading-relaxed">
          {aiSummary || `${drafterName || t('기안자')}님이 상신한 [${category}] 건입니다. 첨부된 내용을 확인 후 결재를 승인해 주세요.`}
        </p>
      </div>

      {/* 퀵 액션 */}
      {onQuickApprove && (
        <div className="mt-3 flex justify-end">
          <button
            onClick={onQuickApprove}
            className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-lg transition shadow-xs flex items-center gap-1"
          >
            {t('app.quickApprove') || "빠른 결재 승인"}
          </button>
        </div>
      )}
    </div>
  );
}

"use client";

import React, { useState } from "react";
import { Sparkles, FileText, AlertCircle, Loader2, Lock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiFetch } from "@/lib/apiClient";
import { isLocalInstallMode } from "@/lib/local/localMode";

export interface ApprovalAiBriefingCardProps {
  docTitle?: string;
  drafterName?: string;
  category?: string;
  amount?: number | string;
  aiSummary?: string;
  contentPreview?: string;
  urgency?: "HIGH" | "NORMAL" | "LOW";
  onQuickApprove?: () => void;
  apiFetchFn?: typeof apiFetch;
}

export interface RequestAiSummaryOptions {
  content?: string;
  docTitle?: string;
  apiFetchFn?: typeof apiFetch;
  t?: (key: string) => string;
}

export interface RequestAiSummaryResult {
  success: boolean;
  summary?: string;
  errorMessage?: string;
}

export async function requestApprovalAiSummary({
  content = "",
  docTitle = "",
  apiFetchFn = apiFetch,
  t = (k: string) => k,
}: RequestAiSummaryOptions): Promise<RequestAiSummaryResult> {
  if (isLocalInstallMode()) {
    try {
      const textToSummarize = content || docTitle || "";
      const res = await apiFetchFn("/api/v2/local-ai", {
        method: "POST",
        body: JSON.stringify({
          action: "chat",
          systemPrompt: "다음 결재 문서를 3줄 이내로 핵심만 요약하세요.",
          prompt: `제목: ${docTitle}\n내용: ${textToSummarize}`,
          maxTokens: 256,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { success: false, errorMessage: data?.error?.message || "로컬 AI가 꺼져 있습니다. 설정 > 로컬 AI에서 켜 주세요." };
      }
      return data?.reply ? { success: true, summary: data.reply } : { success: false, errorMessage: "요약을 만들지 못했습니다" };
    } catch {
      return { success: false, errorMessage: "로컬 AI 요약 요청에 실패했습니다" };
    }
  }
  try {
    const textToSummarize = content || docTitle || "";
    const res = await apiFetchFn("/api/summarize", {
      method: "POST",
      body: JSON.stringify({
        contents: [
          { text: "다음 결재 문서를 3줄로 요약해줘: 제목/금액/핵심 요청" },
          { text: textToSummarize }
        ]
      }),
    });

    if (res.status === 429) {
      return { success: false, errorMessage: t('app.aiLimitExceeded') || "오늘 AI 사용 한도를 초과했습니다" };
    }
    if (!res.ok) {
      return { success: false, errorMessage: t('app.aiSummaryFailed') || "요약을 만들지 못했습니다" };
    }
    const data = await res.json();
    return data?.summary
      ? { success: true, summary: data.summary }
      : { success: false, errorMessage: t('app.aiSummaryFailed') || "요약을 만들지 못했습니다" };
  } catch {
    return { success: false, errorMessage: t('app.aiSummaryFailed') || "요약을 만들지 못했습니다" };
  }
}

export default function ApprovalAiBriefingCard({
  docTitle = "",
  drafterName = "",
  category = "지출결의",
  amount,
  aiSummary = "",
  contentPreview = "",
  urgency = "NORMAL",
  onQuickApprove,
  apiFetchFn = apiFetch,
}: ApprovalAiBriefingCardProps) {
  const { t, formatCurrency } = useLanguage();
  const [generatedSummary, setGeneratedSummary] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeSummary = (aiSummary && aiSummary.trim()) || generatedSummary || "";
  const hasRealSummary = Boolean(activeSummary.trim());
  const localMode = isLocalInstallMode();
  const isAiLocked = false;

  const handleGenerateAiSummary = async () => {
    if (isLoading || isAiLocked) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const result = await requestApprovalAiSummary({ content: contentPreview, docTitle, apiFetchFn, t });
      if (result.success && result.summary) {
        setGeneratedSummary(result.summary);
      } else {
        setErrorMessage(result.errorMessage || t('app.aiSummaryFailed') || "요약을 만들지 못했습니다");
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-gradient-to-br from-indigo-50/80 via-white to-purple-50/50 dark:from-indigo-950/30 dark:via-neutral-900 dark:to-purple-950/20 border border-indigo-100 dark:border-indigo-900/40 rounded-xl p-4 shadow-sm relative overflow-hidden">
      {/* 상단 헤더: 배지(진짜 요약일 때만) 또는 미리보기 제목 */}
      <div className="flex items-center justify-between mb-3">
        {hasRealSummary ? (
          <div className="flex items-center gap-1.5 px-2.5 py-1 bg-indigo-600 text-white rounded-full text-xs font-bold shadow-xs">
            <Sparkles className="w-3.5 h-3.5 animate-spin-slow" />
            {t('app.aiBriefingBadge') || "COBIL AI 결재 요약 브리핑"}
          </div>
        ) : (
          <span className="text-xs font-bold text-gray-700 dark:text-gray-300">
            {t('app.contentPreviewTitle') || "결재 내용 미리보기"}
          </span>
        )}
        {urgency === "HIGH" && (
          <span className="flex items-center gap-1 text-[10px] font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/60 px-2 py-0.5 rounded-full border border-rose-200 dark:border-rose-900">
            <AlertCircle className="w-3 h-3" /> {t('app.urgencyHigh') || "긴급 결재"}
          </span>
        )}
      </div>

      {/* 요약 또는 본문 미리보기 컨텐츠 */}
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-bold text-sm text-gray-900 dark:text-white flex items-center gap-1.5">
            <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
            {docTitle || t('제목 없음')}
          </h3>
          {amount !== undefined && amount !== null && amount !== "" && (
            <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 py-0.5 rounded border border-emerald-100 dark:border-emerald-900 shrink-0 font-mono">
              {formatCurrency(amount)}
            </span>
          )}
        </div>

        <p className="text-xs text-gray-600 dark:text-gray-300 bg-white/70 dark:bg-neutral-800/70 p-2.5 rounded-lg border border-indigo-50/50 dark:border-neutral-800 leading-relaxed">
          {hasRealSummary
            ? activeSummary
            : (contentPreview || `${drafterName || t('기안자')}님이 상신한 [${category}] 건입니다. 첨부된 내용을 확인 후 결재를 승인해 주세요.`)}
        </p>

        {/* 요약이 없을 때: AI 요약 생성 버튼 및 에러 메시지 */}
        {!hasRealSummary && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {isAiLocked ? (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 text-xs font-semibold">
                <Lock className="w-3.5 h-3.5" />{t("local.integrations.firstLaunchLocked")}
              </span>
            ) : (
              <button type="button" onClick={handleGenerateAiSummary} disabled={isLoading} className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold rounded-lg transition shadow-xs flex items-center gap-1.5 cursor-pointer">
                {isLoading ? (<><Loader2 className="w-3.5 h-3.5 animate-spin" />{t('app.generatingAiSummary') || "요약 생성 중..."}</>) : (<><Sparkles className="w-3.5 h-3.5" />{localMode ? "로컬 AI 요약 생성" : (t('app.generateAiSummary') || "AI 요약 생성 (10토큰)")}</>)}
              </button>
            )}
            {errorMessage && (
              <span role="alert" className="text-xs text-rose-600 dark:text-rose-400 font-medium">
                {errorMessage}
              </span>
            )}
          </div>
        )}
      </div>

      {/* 퀵 액션 */}
      {onQuickApprove && (
        <div className="mt-3 flex justify-end">
          <button
            type="button"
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

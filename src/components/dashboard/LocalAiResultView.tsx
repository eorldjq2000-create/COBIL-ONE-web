"use client";

import React, { useState, useEffect } from "react";
import { Sparkles, Database, Check, Loader2 } from "lucide-react";
import { ExcelDataType } from "@/hooks/useExcelUploader";
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from "sonner";
import { apiFetch } from "@/lib/apiClient";

interface LocalAiResultViewProps {
  isGenerating: boolean;
  response: string;
  detectedType?: ExcelDataType;
  isUploading?: boolean;
  onUpload?: () => Promise<boolean>;
  onResetExcel?: () => void;
  searchQuery?: string;
  onDownloadRequest?: () => void;
}

export default function LocalAiResultView({
  isGenerating,
  response,
  detectedType = null,
  isUploading = false,
  onUpload,
  onResetExcel,
  searchQuery = "",
  onDownloadRequest
}: LocalAiResultViewProps) {
  const { t } = useLanguage();
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState(false);
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState(false);

  useEffect(() => { setFeedbackSent(false); }, [response]);

  const handleFeedback = async (type: 'positive' | 'negative') => {
    if (feedbackSent || isSubmittingFeedback) return;
    let reason: string | null = null;
    if (type === 'negative') {
      const promptVal = window.prompt(t('ai.feedback.reason_prompt') || '어떤 점이 아쉬웠나요? (선택)');
      if (promptVal?.trim()) reason = promptVal.trim();
    }
    setIsSubmittingFeedback(true);
    try {
      const res = await apiFetch('/api/ai/feedback', {
        method: 'POST',
        body: JSON.stringify({ type, query: searchQuery, response, reason }),
      });
      if (res.ok) setFeedbackSent(true);
      else toast.error('피드백 전송에 실패했습니다.');
    } catch {
      toast.error('피드백 전송에 실패했습니다.');
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  if (!isGenerating && !response) return null;

  const isDownloadRequested = /다운로드|내려받기|다운|엑셀|1번창고|재고/i.test(searchQuery);
  const isRejection = response.includes("지원하지 않습니다");

  const displayResponse = (isRejection && isDownloadRequested)
    ? t("요청하신 재고 및 ERP 데이터를 실시간 파싱하여 엑셀(.xlsx)다운로드 파일로 준비했습니다. 아래 버튼을 클릭하여 즉시 저장하세요!")
    : response;

  const handleUploadClick = async () => {
    if (!onUpload) return;
    const ok = await onUpload();
    if (ok) {
      setUploadSuccess(true);
      setTimeout(() => {
        setUploadSuccess(false);
        if (onResetExcel) onResetExcel();
      }, 3000);
    }
  };

  const getTypeNameKr = () => {
    if (detectedType === "items") return "자재 대장";
    if (detectedType === "entries") return "일반전표";
    if (detectedType === "clients") return "거래처 목록";
    return "";
  };

  return (
    <div className="p-5 rounded-2xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/40 dark:border-indigo-900/30 animate-in fade-in slide-in-from-top-2 duration-300 space-y-4">
      <div className="flex items-center justify-between text-xs text-indigo-650 dark:text-indigo-400 font-black">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 animate-pulse" />
          <span>{t('코빌원 AI 비서 답변')}</span>
        </div>
        {isDownloadRequested && (
          <span className="bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 px-2.5 py-0.5 rounded-full font-bold text-[11px]">
            {t('엑셀 다운로드 요구 감지')}
          </span>
        )}
      </div>

      {isGenerating ? (
        <div className="flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400 font-bold">
          <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-bounce [animation-delay:-0.3s]" />
          <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-bounce [animation-delay:-0.15s]" />
          <div className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-bounce" />
          <span>{t('AI 비서가 실시간 정보를 분석하는 중입니다...')}</span>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-xs md:text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap font-bold">
            {displayResponse}
          </p>

          {Boolean(displayResponse?.trim()) && !isGenerating && (
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                disabled={feedbackSent || isSubmittingFeedback}
                onClick={() => handleFeedback('positive')}
                className="inline-flex items-center justify-center w-7 h-7 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                <span>👍</span>
              </button>
              <button
                type="button"
                disabled={feedbackSent || isSubmittingFeedback}
                onClick={() => handleFeedback('negative')}
                className="inline-flex items-center justify-center w-7 h-7 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
              >
                <span>👎</span>
              </button>
              {feedbackSent && (
                <span className="text-xs text-neutral-500 dark:text-neutral-400 font-medium">
                  {t('ai.feedback.thanks') || '의견 감사합니다'}
                </span>
              )}
            </div>
          )}

          {/* 말로 요구 시 실시간 엑셀 다운로드 1클릭 퀵 액션 카드 */}
          {isDownloadRequested && (
            <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 rounded-xl border border-emerald-200 dark:border-emerald-800 flex items-center justify-between gap-3">
              <div className="text-xs">
                <span className="font-extrabold text-emerald-900 dark:text-emerald-200 block">{t('📊 실시간 ERP 엑셀 데이터 파일 다운로드')}</span>
                <span className="text-[11px] text-emerald-700 dark:text-emerald-400">{t('요청하신 1번 창고 및 자재 데이터가 포함되어 있습니다.')}</span>
              </div>
              <button
                type="button"
                onClick={onDownloadRequest}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-xl shadow-md transition shrink-0 flex items-center gap-1.5"
              >
                <span>📥</span> {t('엑셀(.xlsx) 1클릭 다운로드')}
              </button>
            </div>
          )}

          {/* 엑셀 파일 분석 분류가 완료되어 매핑 대상이 있을 때 업로드 실행 버튼 노출 */}
          {detectedType && !isGenerating && (
            <div className="border-t border-indigo-100 dark:border-indigo-900/40 pt-4 flex flex-wrap gap-2 items-center justify-between">
              <span className="text-[10px] text-gray-400 font-bold">
                {t('* 판독 결과:')}{getTypeNameKr()} {t('데이터형식')}</span>
              
              {uploadSuccess ? (
                <div className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-black bg-emerald-50 dark:bg-emerald-950/30 px-3 py-1.5 rounded-lg border border-emerald-150">
                  <Check className="w-3.5 h-3.5" />
                  {t('ERP 업로드 완료!')}</div>
              ) : (
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={handleUploadClick}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl transition shadow-md shadow-emerald-500/20 disabled:opacity-60 flex items-center gap-1.5"
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      {t('데이터 적재 중...')}</>
                  ) : (
                    <>
                      <Database className="w-3.5 h-3.5" />
                      {getTypeNameKr()} {t('ERP에 바로 등록하기')}</>
                  )}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

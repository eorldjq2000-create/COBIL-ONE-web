"use client";

import React, { useState } from "react";
import { Sparkles, Database, Check, Loader2 } from "lucide-react";
import { ExcelDataType } from "@/hooks/useExcelUploader";
import { useLanguage } from "@/contexts/LanguageContext";

interface LocalAiResultViewProps {
  isGenerating: boolean;
  response: string;
  detectedType?: ExcelDataType;
  isUploading?: boolean;
  onUpload?: () => Promise<boolean>;
  onResetExcel?: () => void;
}

export default function LocalAiResultView({
  isGenerating,
  response,
  detectedType = null,
  isUploading = false,
  onUpload,
  onResetExcel
}: LocalAiResultViewProps) {
    const { t } = useLanguage();
  const [uploadSuccess, setUploadSuccess] = useState(false);

  if (!isGenerating && !response) return null;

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
      <div className="flex items-center gap-1.5 text-xs text-indigo-650 dark:text-indigo-400 font-black">
        <Sparkles className="w-4 h-4 animate-pulse" />
        <span>{t('코빌원 AI 비서 답변')}</span>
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
            {response}
          </p>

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

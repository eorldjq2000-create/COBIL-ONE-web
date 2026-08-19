"use client";

import React from "react";
import { AlertCircle, Check, Copy } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface MfaBackupCodesDisplayProps {
  backupCodes: string[];
  codesCopied: boolean;
  onCopyCodes: () => void;
  onDownloadCodes: () => void;
  onFinish: () => void;
}

export function MfaBackupCodesDisplay({
  backupCodes,
  codesCopied,
  onCopyCodes,
  onDownloadCodes,
  onFinish,
}: MfaBackupCodesDisplayProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-5">
      <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 rounded-xl flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
        <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
        <span>
          {t("백업 코드(1회용 복구 코드)입니다. 안전한 곳에 보관하세요. 이 모달을 닫으면 다시 확인할 수 없습니다.")}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-2 p-4 bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl font-mono text-xs text-center text-neutral-800 dark:text-neutral-200">
        {backupCodes.map((c, i) => (
          <div key={i} className="py-1 px-2 bg-white dark:bg-neutral-800 rounded-lg shadow-sm">
            {c}
          </div>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onCopyCodes}
          className="flex-1 py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5"
        >
          {codesCopied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
          {t("코드 전체 복사")}
        </button>
        <button
          type="button"
          onClick={onDownloadCodes}
          className="flex-1 py-2.5 px-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 text-xs font-semibold rounded-xl transition flex items-center justify-center gap-1.5"
        >
          {t("텍스트 파일 다운로드")}
        </button>
      </div>

      <button
        type="button"
        onClick={onFinish}
        className="w-full py-3 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl shadow-lg shadow-indigo-500/20 transition"
      >
        {t("안전하게 저장했습니다")}
      </button>
    </div>
  );
}

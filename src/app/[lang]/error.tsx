"use client";

import React, { useEffect } from "react";
import { AlertCircle, RotateCcw, Home } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

interface LangErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function LangError({ error, reset }: LangErrorProps) {
  const { t } = useLanguage();

  useEffect(() => {
    console.error("[COBIL-ONE Runtime Error]:", error);
  }, [error]);

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 flex items-center justify-center mb-6 text-rose-600 dark:text-rose-400 shadow-sm animate-pulse">
        <AlertCircle className="w-8 h-8" />
      </div>

      <h2 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2">
        {t("화면을 불러오는 중 오류가 발생했습니다")}
      </h2>

      <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-md mb-6 leading-relaxed">
        {t("일시적인 통신 오류이거나 데이터 처리 중 문제가 발생했습니다. 다시 시도하시거나 메인 대시보드로 이동해 주세요.")}
      </p>

      {error.digest && (
        <div className="mb-6 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs font-mono text-neutral-400">
          {t("오류 코드")}: {error.digest}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          onClick={() => reset()}
          className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm transition-colors shadow-sm flex items-center gap-2"
        >
          <RotateCcw className="w-4 h-4" />
          {t("다시 시도")}
        </button>
        <Link
          href="/dashboard"
          className="px-5 py-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-semibold text-sm transition-colors flex items-center gap-2"
        >
          <Home className="w-4 h-4" />
          {t("대시보드로 이동")}
        </Link>
      </div>
    </div>
  );
}

"use client";

import React, { useEffect } from "react";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useRouter } from "next/navigation";
import { getRouteLocale } from "@/utils/locale";

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function LocalizedError({ error, reset }: ErrorProps) {
  const { t, lang } = useLanguage();
  const router = useRouter();

  useEffect(() => {
    console.error("[Route Error Caught]:", error);
  }, [error]);

  const handleGoHome = () => {
    router.replace(`/${getRouteLocale(lang)}/dashboard`);
  };

  return (
    <main className="min-h-[70vh] flex flex-col items-center justify-center p-6 text-center">
      <div className="w-16 h-16 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-850 flex items-center justify-center mb-6 text-rose-600 dark:text-rose-400 shadow-sm animate-pulse">
        <AlertTriangle className="w-8 h-8" />
      </div>

      <h1 className="text-2xl font-bold text-neutral-900 dark:text-neutral-50 mb-2">
        {t("오류가 발생했습니다")}
      </h1>

      <p className="text-sm text-neutral-500 dark:text-neutral-400 max-w-md mb-6 leading-relaxed">
        {t("페이지를 불러오는 도중 예기치 못한 문제가 발생했습니다. 다시 시도하거나 대시보드로 이동해 주세요.")}
      </p>

      {error.digest && (
        <div className="mb-6 px-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs font-mono text-neutral-400">
          Code: {error.digest}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-center gap-3">
        <button
          onClick={() => reset()}
          className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-colors shadow-sm flex items-center gap-2 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          {t("다시 시도")}
        </button>

        <button
          onClick={handleGoHome}
          className="px-5 py-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-semibold text-sm transition-colors flex items-center gap-2 cursor-pointer"
        >
          <Home className="w-4 h-4" />
          {t("대시보드로 이동")}
        </button>
      </div>
    </main>
  );
}

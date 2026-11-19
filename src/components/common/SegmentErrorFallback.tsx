"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface SegmentErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
}

export function SegmentErrorFallback({ error, reset, title }: SegmentErrorProps) {
  const { t } = useLanguage();

  useEffect(() => {
    console.error("Segment Error Boundary caught error:", error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 bg-neutral-50 dark:bg-neutral-900 rounded-xl my-4">
      <AlertTriangle className="w-12 h-12 text-red-500 mb-4" />
      <h2 className="text-xl font-bold mb-4 text-gray-900 dark:text-white">
        {title ? t(title) : t("페이지 오류가 발생했습니다.")}
      </h2>
      <div className="w-full max-w-xl bg-white dark:bg-black p-6 rounded-lg shadow border border-red-200 dark:border-red-900">
        <p className="text-sm font-mono text-red-600 dark:text-red-400 break-all whitespace-pre-wrap">
          {error.message || "알 수 없는 오류가 발생했습니다."}
        </p>
        {process.env.NODE_ENV !== "production" && error.stack && (
          <details className="mt-4">
            <summary className="cursor-pointer text-sm text-gray-500 hover:text-gray-700">
              {t("오류 상세 보기")}
            </summary>
            <pre className="mt-2 text-xs font-mono text-gray-400 overflow-x-auto p-4 bg-gray-100 dark:bg-neutral-800 rounded">
              {error.stack}
            </pre>
          </details>
        )}
      </div>
      <button
        onClick={() => reset()}
        className="mt-6 px-5 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors font-semibold text-sm"
      >
        {t("다시 시도")}
      </button>
    </div>
  );
}

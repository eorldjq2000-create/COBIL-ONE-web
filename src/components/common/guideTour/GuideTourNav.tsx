"use client";

import React from "react";
import { ChevronRight, ChevronLeft, Check } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

// Bottom navigation buttons of InteractiveGuideTour (moved verbatim).
interface GuideTourNavProps {
  isFirst: boolean;
  isLast: boolean;
  onClose: () => void;
  handlePrev: () => void;
  handleNext: () => void;
}

export default function GuideTourNav({ isFirst, isLast, onClose, handlePrev, handleNext }: GuideTourNavProps) {
  const { t } = useLanguage();

  return (
    <>
    {/* 하단 네비게이션 버튼 */}
    <div className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-neutral-800">
      <button
        type="button"
        onClick={onClose}
        className="text-xs text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition font-medium"
      >
        {t("건너뛰기")}
      </button>

      <div className="flex items-center gap-2">
        {!isFirst && (
          <button
            type="button"
            onClick={handlePrev}
            className="px-3 py-1.5 text-xs font-semibold text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition flex items-center gap-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            {t("이전")}
          </button>
        )}
        <button
          type="button"
          onClick={handleNext}
          className="px-4 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs transition flex items-center gap-1"
        >
          {isLast ? (
            <>
              <Check className="w-3.5 h-3.5" />
              {t("투어 완료")}
            </>
          ) : (
            <>
              {t("다음")}
              <ChevronRight className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </div>
    </div>
    </>
  );
}

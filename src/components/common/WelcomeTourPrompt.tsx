"use client";

import React, { useState, useEffect } from "react";
import { Sparkles, X, ChevronRight } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface WelcomeTourPromptProps {
  onStartTour: () => void;
}

const STORAGE_KEY = "cobil_welcome_tour_v1";

export default function WelcomeTourPrompt({ onStartTour }: WelcomeTourPromptProps) {
  const { t } = useLanguage();
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    // 이미 확인했거나 닫은 사용자인지 검사
    const hasSeen = localStorage.getItem(STORAGE_KEY);
    if (!hasSeen) {
      // 첫 방문 시 1.5초 후 부드럽게 팝업 표출
      const timer = setTimeout(() => {
        setIsVisible(true);
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, []);

  if (!isVisible) return null;

  const handleDismiss = () => {
    localStorage.setItem(STORAGE_KEY, "true");
    setIsVisible(false);
  };

  const handleAccept = () => {
    localStorage.setItem(STORAGE_KEY, "true");
    setIsVisible(false);
    onStartTour();
  };

  return (
    <div className="fixed bottom-6 right-6 z-40 max-w-sm w-[calc(100vw-3rem)] bg-white dark:bg-neutral-900 border-2 border-indigo-500/80 rounded-3xl p-5 shadow-[0_10px_35px_rgba(99,102,241,0.25)] animate-in slide-in-from-bottom-5 duration-300">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-xl">
            <Sparkles className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">
              {t("COBIL-ONE에 오신 것을 환영합니다!")}
            </h4>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t("1분 만에 핵심 기능을 체득하는 온보딩 투어를 시작할까요?")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleDismiss}
          className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex items-center justify-end gap-2 mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800">
        <button
          type="button"
          onClick={handleDismiss}
          className="px-3 py-1.5 text-xs text-neutral-500 hover:text-neutral-700 dark:text-neutral-400 dark:hover:text-neutral-200 font-medium transition"
        >
          {t("다음에 할게요")}
        </button>
        <button
          type="button"
          onClick={handleAccept}
          className="px-4 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-xs transition flex items-center gap-1"
        >
          {t("✨ 1분 투어 시작하기")}
          <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

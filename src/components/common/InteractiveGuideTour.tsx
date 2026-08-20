"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  ChevronRight,
  ChevronLeft,
  BookOpen,
  Sparkles,
  Check,
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { ManualModuleKey } from "./SlideOverManualDrawer";

export interface TourStep {
  targetId?: string;
  targetSelector?: string;
  title: string;
  description: string;
  moduleKey?: ManualModuleKey;
  position?: "top" | "bottom" | "left" | "right" | "center";
}

interface InteractiveGuideTourProps {
  isOpen: boolean;
  onClose: () => void;
  steps: TourStep[];
  onOpenManual?: (moduleKey?: ManualModuleKey) => void;
}

export default function InteractiveGuideTour({
  isOpen,
  onClose,
  steps,
  onOpenManual,
}: InteractiveGuideTourProps) {
  const { t } = useLanguage();
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  // 투어 열릴 때 인덱스 0으로 초기화
  useEffect(() => {
    if (isOpen) {
      setCurrentStepIndex(0);
      setTargetRect(null);
    }
  }, [isOpen, steps]);

  const currentStep = steps[currentStepIndex] || steps[0];

  // 대상 요소 위치 계산
  useEffect(() => {
    if (!isOpen || !currentStep) return;

    const findTarget = () => {
      try {
        let el: HTMLElement | null = null;
        if (currentStep.targetId) {
          el = document.getElementById(currentStep.targetId);
        } else if (currentStep.targetSelector) {
          el = document.querySelector(currentStep.targetSelector);
        }

        if (el && typeof el.getBoundingClientRect === "function") {
          if (typeof el.scrollIntoView === "function") {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
          }
          const rect = el.getBoundingClientRect();
          setTargetRect(rect);
        } else {
          setTargetRect(null);
        }
      } catch (err) {
        console.warn("[InteractiveGuideTour] Target calculation skipped:", err);
        setTargetRect(null);
      }
    };

    findTarget();
    window.addEventListener("resize", findTarget);
    return () => window.removeEventListener("resize", findTarget);
  }, [isOpen, currentStepIndex, currentStep]);

  if (!isOpen || !currentStep || steps.length === 0) return null;

  const isFirst = currentStepIndex === 0;
  const isLast = currentStepIndex >= steps.length - 1;

  const handleNext = () => {
    if (isLast) {
      onClose();
    } else {
      setCurrentStepIndex(prev => Math.min(prev + 1, steps.length - 1));
    }
  };

  const handlePrev = () => {
    if (!isFirst) {
      setCurrentStepIndex(prev => Math.max(prev - 1, 0));
    }
  };

  return (
    <div className="fixed inset-0 z-50 pointer-events-auto">
      {/* 1. 어두운 배경 오버레이 */}
      <div className="absolute inset-0 bg-black/65 backdrop-blur-xs transition-opacity duration-300" />

      {/* 2. 대상 요소 스포트라이트 박스 */}
      {targetRect && (
        <div
          style={{
            top: targetRect.top - 6,
            left: targetRect.left - 6,
            width: targetRect.width + 12,
            height: targetRect.height + 12,
          }}
          className="absolute z-50 rounded-2xl ring-4 ring-indigo-500/80 shadow-[0_0_40px_rgba(99,102,241,0.6)] pointer-events-none transition-all duration-300 animate-pulse"
        />
      )}

      {/* 3. 투어 안내 말풍선 카드 */}
      <div className="absolute inset-0 flex items-center justify-center p-4 pointer-events-none">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl w-full max-w-md p-6 space-y-5 shadow-2xl pointer-events-auto animate-in zoom-in-95 duration-200">
          {/* 헤더 */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="p-1.5 bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 rounded-lg">
                <Sparkles className="w-4 h-4" />
              </span>
              <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 font-mono">
                STEP {currentStepIndex + 1} / {steps.length}
              </span>
            </div>
            <button
              onClick={onClose}
              className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 본문 설명 */}
          <div className="space-y-1.5">
            <h4 className="text-base font-bold text-neutral-900 dark:text-white">
              {currentStep.title}
            </h4>
            <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed whitespace-pre-line">
              {currentStep.description}
            </p>
          </div>

          {/* 중간 액션: [📖 상세 매뉴얼 보기] 링크 */}
          {onOpenManual && currentStep.moduleKey && (
            <div className="pt-1 border-t border-neutral-100 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenManual(currentStep.moduleKey);
                }}
                className="w-full py-2 px-3 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/20 dark:hover:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 transition"
              >
                <BookOpen className="w-3.5 h-3.5" />
                {t("이 기능의 상세 업무 매뉴얼 열기 (Slide-over)")}
              </button>
            </div>
          )}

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
        </div>
      </div>
    </div>
  );
}

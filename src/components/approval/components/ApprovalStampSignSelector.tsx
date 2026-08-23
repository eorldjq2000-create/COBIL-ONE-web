"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Stamp, PenTool, CheckCircle2 } from "lucide-react";
import type { ApprovalSignPolicyMode } from "@/types/approvalPolicy";

interface ApprovalStampSignSelectorProps {
  effectiveMode: ApprovalSignPolicyMode;
  signMethod: "STAMP" | "SIGNATURE";
  setSignMethod: (method: "STAMP" | "SIGNATURE") => void;
  userStampUrl?: string;
  userName?: string;
  onOpenStampUploader?: () => void;
}

export default function ApprovalStampSignSelector({
  effectiveMode,
  signMethod,
  setSignMethod,
  userStampUrl,
  userName = "결재자",
  onOpenStampUploader,
}: ApprovalStampSignSelectorProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-2">
      {/* 1. 날인 방식 선택 탭 (FLEXIBLE 모드일 때만 탭 전환 노출) */}
      {effectiveMode === "FLEXIBLE" && (
        <div className="flex items-center justify-between bg-gray-200/70 dark:bg-neutral-850 p-1 rounded-xl">
          <button
            type="button"
            onClick={() => setSignMethod("STAMP")}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              signMethod === "STAMP"
                ? "bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                : "text-gray-500 dark:text-neutral-400 hover:text-gray-800"
            }`}
          >
            <Stamp className="w-3.5 h-3.5" />
            {t("내 도장 날인 (1초 승인)")}
          </button>
          <button
            type="button"
            onClick={() => setSignMethod("SIGNATURE")}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-bold transition flex items-center justify-center gap-1.5 ${
              signMethod === "SIGNATURE"
                ? "bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-400 shadow-xs"
                : "text-gray-500 dark:text-neutral-400 hover:text-gray-800"
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            {t("직접 자필 서명")}
          </button>
        </div>
      )}

      {/* 2. 도장 날인 모드 뷰 (STAMP) */}
      {signMethod === "STAMP" && (
        <div className="p-3 bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl flex items-center justify-between shadow-2xs">
          <div className="flex items-center gap-3">
            {userStampUrl ? (
              <div className="w-11 h-11 relative flex items-center justify-center p-0.5 border border-red-200 dark:border-red-900/40 rounded-lg bg-red-50/30">
                <img
                  src={userStampUrl}
                  alt={`${userName} 도장`}
                  className="max-w-full max-h-full object-contain filter drop-shadow-[0_0_2px_rgba(220,38,38,0.4)]"
                />
              </div>
            ) : (
              <div className="w-10 h-10 rounded-full border-2 border-red-600 flex items-center justify-center text-[10px] font-bold text-red-500 font-serif rotate-[-10deg] bg-red-50/50">
                {userName.slice(0, 3)}인
              </div>
            )}
            <div>
              <h5 className="text-xs font-bold text-gray-800 dark:text-neutral-200 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                {userStampUrl ? t("등록된 전자 직인으로 승인") : t("기본 전자도장으로 승인")}
              </h5>
              <p className="text-[11px] text-gray-400 dark:text-neutral-500">
                {t("별도 서명 없이 하단 [결재 승인] 버튼으로 1초 만에 즉시 날인됩니다.")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenStampUploader && (
              <button
                type="button"
                onClick={onOpenStampUploader}
                className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline px-2 py-1 bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 rounded-lg transition"
              >
                {userStampUrl ? t("도장 변경") : t("+ 도장 등록")}
              </button>
            )}

            {effectiveMode === "STAMP_ONLY" && (
              <button
                type="button"
                onClick={() => setSignMethod("SIGNATURE")}
                className="text-[11px] font-bold text-gray-500 dark:text-neutral-400 hover:underline px-2 py-1"
              >
                {t("자필 서명 전환")}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Eye, CheckCircle2, PenTool, SlidersHorizontal, BadgeDollarSign } from "lucide-react";
import type { ApprovalSignPolicyMode } from "@/types/approvalPolicy";

interface PolicyLivePreviewProps {
  selectedMode: ApprovalSignPolicyMode;
  thresholdAmount: number;
}

export default function PolicyLivePreview({
  selectedMode,
  thresholdAmount,
}: PolicyLivePreviewProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="p-5 bg-gradient-to-br from-slate-900 to-indigo-950 text-white rounded-2xl space-y-4 shadow-xl border border-indigo-900/50">
      <div className="flex items-center justify-between border-b border-indigo-800/40 pb-3">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-indigo-400" />
          <h4 className="text-xs font-extrabold tracking-wide uppercase">
            {t("현재 설정 기준 결재창 하단 UI 실시간 미리보기")}
          </h4>
        </div>
        <span className="text-[10px] px-2 py-0.5 bg-indigo-500/20 text-indigo-300 rounded-md font-mono border border-indigo-400/30">
          Live Preview
        </span>
      </div>

      <div className="p-4 bg-slate-950/60 rounded-xl border border-indigo-900/40 space-y-3">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>[모의 문서] 2026년 하반기 생산라인 자동화 장비 도입 품의서</span>
          <span className="font-mono text-indigo-300 font-bold">{formatCurrency(15000000)}</span>
        </div>

        <div className="p-3 bg-neutral-900/80 rounded-xl border border-neutral-800 flex items-center justify-between">
          {selectedMode === "STAMP_ONLY" && (
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full border-2 border-red-500 flex items-center justify-center text-[10px] font-bold text-red-500 font-serif rotate-[-10deg] bg-red-500/10">
                결재인
              </div>
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  {t("등록된 전자 직인으로 승인 (1초 원클릭)")}
                </div>
                <div className="text-[10px] text-neutral-400">
                  {t("서명 패드 없이 하단 승인 버튼으로 즉시 승인됩니다.")}
                </div>
              </div>
            </div>
          )}

          {selectedMode === "SIGNATURE_REQUIRED" && (
            <div className="flex items-center gap-3">
              <div className="p-2 bg-rose-500/20 text-rose-400 rounded-lg">
                <PenTool className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-white">
                  {t("자필 전자서명 필수 모드")}
                </div>
                <div className="text-[10px] text-neutral-400">
                  {t("모든 결재자가 캔버스 서명 패드에 직접 서명해야 합니다.")}
                </div>
              </div>
            </div>
          )}

          {selectedMode === "FLEXIBLE" && (
            <div className="flex items-center gap-3">
              <div className="p-2 bg-indigo-500/20 text-indigo-400 rounded-lg">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-white">
                  {t("자율 선택 탭 모드")}
                </div>
                <div className="text-[10px] text-neutral-400">
                  {t("[내 도장 날인] ↔ [직접 자필 서명] 탭을 결재자가 자유롭게 선택합니다.")}
                </div>
              </div>
            </div>
          )}

          {selectedMode === "AMOUNT_THRESHOLD" && (
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-500/20 text-amber-400 rounded-lg">
                <BadgeDollarSign className="w-5 h-5" />
              </div>
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-1.5">
                  <span>{t("금액 기준 자동 분기 모드")}</span>
                  <span className="text-[10px] px-1.5 py-0.2 bg-rose-500/30 text-rose-300 rounded border border-rose-500/40">
                    고액 기안 (자필 서명 필수)
                  </span>
                </div>
                <div className="text-[10px] text-neutral-400">
                  {formatCurrency(thresholdAmount)} 이상이므로 자필 서명이 필수로 요구됩니다.
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { CheckCircle2, SlidersHorizontal, Zap, PenTool, BadgeDollarSign } from "lucide-react";
import type { ApprovalSignPolicyMode } from "@/types/approvalPolicy";

interface PolicyOptionCardsProps {
  selectedMode: ApprovalSignPolicyMode;
  onSelectMode: (mode: ApprovalSignPolicyMode) => void;
  canEdit: boolean;
}

export default function PolicyOptionCards({
  selectedMode,
  onSelectMode,
  canEdit,
}: PolicyOptionCardsProps) {
  const { t } = useLanguage();

  const POLICY_OPTIONS: Array<{
    id: ApprovalSignPolicyMode;
    title: string;
    badge: string;
    badgeColor: string;
    icon: any;
    desc: string;
  }> = [
    {
      id: "FLEXIBLE",
      title: t("자율 선택 모드 (Flexible)") || "자율 선택 모드 (Flexible)",
      badge: t("기본 권장") || "기본 권장",
      badgeColor: "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300 border-indigo-200",
      icon: SlidersHorizontal,
      desc: t("결재자에게 [내 도장 날인]과 [직접 자필 서명] 선택 탭을 모두 제공합니다. 도장이 있으면 도장이 기본 선택되어 원클릭 승인할 수 있고, 자필 서명으로 언제든 전환 가능합니다."),
    },
    {
      id: "STAMP_ONLY",
      title: t("도장 원클릭 초고속 모드 (Speed First)") || "도장 원클릭 초고속 모드 (Speed First)",
      badge: t("초고속 처리") || "초고속 처리",
      badgeColor: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border-emerald-200",
      icon: Zap,
      desc: t("복잡한 서명 그리기 없이 등록된 전자 도장으로 1초 만에 즉시 승인합니다. 도장이 등록되지 않은 직원에게만 서명 패드를 띄워 유도합니다."),
    },
    {
      id: "SIGNATURE_REQUIRED",
      title: t("자필 서명 필수 모드 (Security & Audit)") || "자필 서명 필수 모드 (Security & Audit)",
      badge: t("보안 & 감사 강화") || "보안 & 감사 강화",
      badgeColor: "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-200",
      icon: PenTool,
      desc: t("모든 결재 승인 시 결재자가 캔버스 패드에 마우스/터치로 직접 자필 서명을 작성하도록 강제합니다. 결재자의 명확한 자필 승인 증적이 필수적인 기업에 적합합니다."),
    },
    {
      id: "AMOUNT_THRESHOLD",
      title: t("스마트 금액 분기 모드 (Hybrid)") || "스마트 금액 분기 모드 (Hybrid)",
      badge: t("스마트 분기") || "스마트 분기",
      badgeColor: "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border-amber-200",
      icon: BadgeDollarSign,
      desc: t("설정한 기준 금액 미만의 소액/일반 기안은 [도장 원클릭]으로 빠르게, 기준 금액 이상의 고액 기안은 [자필 서명 필수]로 자동 전환합니다."),
    }
  ];

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {POLICY_OPTIONS.map((opt) => {
        const isSelected = selectedMode === opt.id;
        const Icon = opt.icon;

        return (
          <div
            key={opt.id}
            onClick={() => canEdit && onSelectMode(opt.id)}
            className={`p-5 rounded-2xl border-2 transition-all flex flex-col justify-between cursor-pointer relative overflow-hidden ${
              isSelected
                ? "border-indigo-600 dark:border-indigo-500 bg-indigo-50/40 dark:bg-indigo-950/20 shadow-md ring-2 ring-indigo-500/20"
                : "border-gray-200 dark:border-neutral-800 hover:border-gray-300 dark:hover:border-neutral-700 bg-white dark:bg-neutral-900"
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <div className={`p-2 rounded-xl ${
                    isSelected ? "bg-indigo-600 text-white" : "bg-gray-100 dark:bg-neutral-800 text-gray-600 dark:text-neutral-400"
                  }`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-extrabold text-gray-900 dark:text-white">
                    {opt.title}
                  </h3>
                </div>

                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${opt.badgeColor}`}>
                  {opt.badge}
                </span>
              </div>

              <p className="text-xs text-gray-600 dark:text-neutral-400 leading-relaxed">
                {opt.desc}
              </p>
            </div>

            <div className="mt-4 pt-3 border-t border-gray-150 dark:border-neutral-800 flex items-center justify-between text-xs">
              <span className="text-[11px] text-gray-400 font-medium">
                {isSelected ? t("현재 선택됨") : t("클릭하여 선택")}
              </span>
              <div className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                isSelected ? "bg-indigo-600 border-indigo-600 text-white" : "border-gray-300 dark:border-neutral-700"
              }`}>
                {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

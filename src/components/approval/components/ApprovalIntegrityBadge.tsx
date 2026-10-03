"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  useApprovalIntegrity,
  type IntegrityStatus,
} from "@/hooks/approval/useApprovalIntegrity";
import { Loader2, ShieldCheck, ShieldAlert, Shield } from "lucide-react";

interface ApprovalIntegrityBadgeProps {
  approvalId?: string | null;
  enabled?: boolean;
  status?: IntegrityStatus;
}

export default function ApprovalIntegrityBadge({
  approvalId,
  enabled = true,
  status: propStatus,
}: ApprovalIntegrityBadgeProps) {
  const { t } = useLanguage();
  const hookResult = useApprovalIntegrity(approvalId, enabled && !propStatus);
  const currentStatus = propStatus || hookResult.status;

  if (!enabled && !propStatus) {
    return null;
  }

  if (currentStatus === "loading") {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md
          text-[10px] font-bold bg-gray-50 text-gray-500 border border-gray-200
          dark:bg-neutral-800 dark:text-neutral-400 dark:border-neutral-700
          print:hidden"
        title={t("확인 중...")}
      >
        <Loader2 className="w-3 h-3 animate-spin text-gray-400" />
      </span>
    );
  }

  const tooltip = t("시스템 기록 기준의 변경 여부 확인이며, 법적 원본 증명이나 전자서명이 아닙니다.");

  if (currentStatus === "verified") {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md
          text-[10px] font-bold bg-emerald-50 text-emerald-700 border
          border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400
          dark:border-emerald-800 print:hidden"
        title={tooltip}
      >
        <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
        {t("결재 후 변경 없음")}
      </span>
    );
  }

  if (currentStatus === "tampered") {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md
          text-[10px] font-bold bg-rose-50 text-rose-700 border
          border-rose-200 dark:bg-rose-950/40 dark:text-rose-400
          dark:border-rose-800 print:hidden"
        title={tooltip}
      >
        <ShieldAlert className="w-3 h-3 text-rose-600 dark:text-rose-400" />
        {t("결재 후 내용 변경 감지")}
      </span>
    );
  }

  if (currentStatus === "no_hash") {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md
          text-[10px] font-bold bg-gray-100 text-gray-600 border
          border-gray-200 dark:bg-neutral-800 dark:text-neutral-400
          dark:border-neutral-700 print:hidden"
        title={tooltip}
      >
        <Shield className="w-3 h-3 text-gray-500 dark:text-neutral-400" />
        {t("원본 확인 정보 없음")}
      </span>
    );
  }

  // error
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md
        text-[10px] font-bold bg-gray-100 text-gray-500 border
        border-gray-200 dark:bg-neutral-800 dark:text-neutral-400
        dark:border-neutral-700 print:hidden"
      title={tooltip}
    >
      <Shield className="w-3 h-3 text-gray-400 dark:text-neutral-500" />
      {t("확인 실패")}
    </span>
  );
}

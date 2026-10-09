"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { calculateCapability, type SpcLimits, type SpcSpecLines } from "@/lib/qms/spc";

export interface QmsSpcCapabilityCardProps {
  limits: SpcLimits | null | undefined;
  spec: SpcSpecLines | null | undefined;
}

export function QmsSpcCapabilityCard({ limits, spec }: QmsSpcCapabilityCardProps) {
  const { t } = useLanguage();
  const res = calculateCapability(limits, spec);

  const renderBadge = () => {
    if (res.reason !== "OK" && res.reason !== "ONE_SIDED") return null;
    if (res.cpk === null) return null;
    if (res.cpk >= 1.67) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
          {t("qms.cap.excellent") || "매우 우수"}
        </span>
      );
    }
    if (res.cpk >= 1.33) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
          {t("qms.cap.good") || "양호"}
        </span>
      );
    }
    if (res.cpk >= 1.00) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
          {t("qms.cap.fair") || "보통"}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300 border border-red-200 dark:border-red-800">
        {t("qms.cap.poor") || "개선 필요"}
      </span>
    );
  };

  const renderReason = () => {
    if (res.reason === "OK" || res.reason === "ONE_SIDED") return null;
    if (res.reason === "NO_SPEC") {
      return <span className="text-xs text-amber-600 dark:text-amber-400">{t("qms.cap.noSpec") || "규격 상·하한이 없습니다"}</span>;
    }
    if (res.reason === "NO_LIMITS") {
      return <span className="text-xs text-amber-600 dark:text-amber-400">{t("qms.cap.noLimits") || "관리도를 계산할 수 없습니다"}</span>;
    }
    if (res.reason === "UNSUPPORTED_N") {
      return <span className="text-xs text-amber-600 dark:text-amber-400">{t("qms.cap.unsupportedN") || "부분군 크기 2~10 만 지원합니다"}</span>;
    }
    if (res.reason === "ZERO_SIGMA") {
      return <span className="text-xs text-amber-600 dark:text-amber-400">{t("qms.cap.zeroSigma") || "산포가 0이라 계산할 수 없습니다"}</span>;
    }
    return null;
  };

  return (
    <div className="bg-white dark:bg-neutral-900 p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
          {t("qms.cap.title") || "공정능력 Cp/Cpk(군내)"}
        </h4>
        {renderBadge()}
      </div>

      {res.reason !== "OK" && res.reason !== "ONE_SIDED" ? (
        <div className="py-2">{renderReason()}</div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          <div className="p-3 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700/60">
            <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block">Cp</span>
            <span className="text-base font-bold text-neutral-800 dark:text-neutral-100">
              {res.cp !== null ? res.cp.toFixed(2) : "-"}
            </span>
          </div>
          <div className="p-3 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700/60">
            <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 block">Cpk</span>
            <span className="text-base font-bold text-neutral-800 dark:text-neutral-100">
              {res.cpk !== null ? res.cpk.toFixed(2) : "-"}
            </span>
          </div>
        </div>
      )}

      <p className="text-[11px] text-neutral-400 dark:text-neutral-500">
        {t("qms.cap.note") || "군내 표준편차(R̄/d2) 기준 — 최근 200건"}
      </p>
    </div>
  );
}

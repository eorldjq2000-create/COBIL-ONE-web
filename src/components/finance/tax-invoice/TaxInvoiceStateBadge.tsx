"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { invoiceBadge } from "@/lib/finance/taxInvoice/issueFlow/invoiceBadge";
import type { DisplayTone } from "@/lib/finance/taxInvoice/displayState";

const TONE_CLASS: Record<DisplayTone, string> = {
  default: "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300",
  info: "bg-sky-100 text-sky-800 dark:bg-sky-950/40 dark:text-sky-300",
  success: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300",
  warning: "bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300",
  danger: "bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300",
  neutral: "bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400",
};

const SENT_PREFIX = "국세청 전송 완료";

export default function TaxInvoiceStateBadge({ inv }: { inv: Record<string, unknown> }) {
  const { t } = useLanguage();
  const badge = invoiceBadge(inv);

  function translate(label: string): string {
    if (label.startsWith(SENT_PREFIX)) return t("국세청 전송 완료") + label.slice(SENT_PREFIX.length);
    switch (label) {
      case "시험 발행": return t("시험 발행");
      case "승인번호 충돌 — 대사 필요": return t("승인번호 충돌 — 대사 필요");
      case "역발행 거부·취소": return t("역발행 거부·취소");
      case "공급자 발행 대기": return t("공급자 발행 대기");
      case "발행 확인 필요(자동 확인 실패 — 관리자 확인)": return t("발행 확인 필요(자동 확인 실패 — 관리자 확인)");
      case "발행 실패": return t("발행 실패");
      case "발행 완료(수기 확인)": return t("발행 완료(수기 확인)");
      case "국세청 전송 대기": return t("국세청 전송 대기");
      case "국세청 전송 실패": return t("국세청 전송 실패");
      case "발행 확인 중": return t("발행 확인 중");
      case "완료": return t("완료");
      case "국세청 미전송(내부 기록)": return t("국세청 미전송(내부 기록)");
      case "발행 취소": return t("발행 취소");
      default: return label;
    }
  }

  return (
    <span className={`px-2 py-0.5 rounded text-[11px] font-black ${TONE_CLASS[badge.tone]}`}>
      {translate(badge.label)}
    </span>
  );
}

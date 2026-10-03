"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

// 수주 줄의 단가 출처 표시. 출처 없는 기존 줄은 LEGACY_UNKNOWN 으로 읽는다(마스터로 오표시 금지).
export default function PriceSourceBadge({ source }: { source?: string }) {
  const { t } = useLanguage();
  if (!source) return null;
  const cls = "block mt-1 text-[10px] font-semibold text-neutral-400";
  if (source === "PRICE_LIST") return <span className={cls + " !text-blue-500"}>{t('거래처 단가표 적용')}</span>;
  if (source === "MASTER") return <span className={cls}>{t('마스터 단가')}</span>;
  if (source === "MANUAL") return <span className={cls + " !text-amber-500"}>{t('수동 변경 단가')}</span>;
  if (source === "QUOTATION") return <span className={cls}>{t('견적 단가')}</span>;
  return <span className={cls}>{t('출처 미상(기존 수주)')}</span>;
}

"use client";

import React from "react";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { useLanguage } from "@/contexts/LanguageContext";

/**
 * 데모 모드 활성 시 화면 상단에 표시되는 노란 안내 배지.
 * 발표자가 현재 투자 시연 모드임을 인지할 수 있게 한다.
 * isDemoMode=false 이면 아무것도 렌더링하지 않는다.
 */
export default function DemoBadge() {
  const { isDemoMode } = useFeatureFlags();
  const { t } = useLanguage();

  if (!isDemoMode) return null;

  return (
    <div
      className="fixed top-0 left-0 right-0 z-[9999] flex items-center justify-center gap-2 bg-amber-400 text-amber-950 py-1.5 text-xs font-bold tracking-wide shadow-sm"
      role="status"
      aria-live="polite"
    >
      <span className="inline-block w-2 h-2 rounded-full bg-amber-700 animate-pulse" />
      {t("데모 모드 활성화 — 화면 데이터는 시연용이며 실제 DB에는 영향 없음")}
    </div>
  );
}

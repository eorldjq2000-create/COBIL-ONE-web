"use client";

import React from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface VatStatusBannerProps {
  isApiConnected: boolean | null;
}

export function VatStatusBanner({ isApiConnected }: VatStatusBannerProps) {
  const { t } = useLanguage();

  if (isApiConnected === null) return null;

  return isApiConnected ? (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded-full text-sm font-semibold">
      <CheckCircle2 className="w-4 h-4" />
      {t('홈택스 자동 연동 준비 중 — 지금은 합계표 엑셀 업로드로 반영됩니다')}
    </div>
  ) : (
    <div
      className="flex items-center gap-2 px-3 py-1.5 bg-yellow-100 text-yellow-700 dark:bg-yellow-900/30 dark:text-yellow-400 rounded-full text-sm font-semibold shadow-sm"
      title={t('수동 조회 및 폴백 모드 활성화됨')}
    >
      <AlertTriangle className="w-4 h-4" />
      {t('수동 조회 및 폴백 모드 활성화됨')}
    </div>
  );
}

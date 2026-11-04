"use client";

import React from 'react';
import { CheckCircle2, AlertTriangle, ShieldAlert } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface VatStatusBannerProps {
  isApiConnected: boolean | null;
  certRegistered?: boolean;
}

export function VatStatusBanner({ isApiConnected, certRegistered }: VatStatusBannerProps) {
  const { t } = useLanguage();

  if (isApiConnected === null) return null;

  if (isApiConnected && certRegistered === false) {
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300 rounded-full text-xs font-semibold">
        <ShieldAlert className="w-4 h-4 text-amber-600" />
        {t('홈택스 인증서 등록 필요')}
      </div>
    );
  }

  if (isApiConnected) {
    return (
      <div className="flex items-center gap-2 px-3 py-1.5 bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded-full text-xs font-semibold">
        <CheckCircle2 className="w-4 h-4" />
        {t('팝빌 홈택스 자동 연동 연결됨')}
      </div>
    );
  }

  return (
    <div
      className="flex items-center gap-2 px-3 py-1.5 bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300 rounded-full text-xs font-semibold shadow-sm"
      title={t('수동 조회 및 폴백 모드 활성화됨')}
    >
      <AlertTriangle className="w-4 h-4 text-amber-500" />
      {t('합계표 엑셀 업로드 모드')}
    </div>
  );
}

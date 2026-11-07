"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Coins, AlertCircle } from "lucide-react";

export default function AiTokenLotsSection() {
  const { t } = useLanguage();

  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-6 space-y-4">
      <div className="flex items-center gap-3">
        <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950 text-emerald-600 rounded-xl">
          <Coins className="w-6 h-6" />
        </div>
        <div>
          <h3 className="font-semibold text-neutral-900 dark:text-white">
            {t("AI 토큰 보유 현황")}
          </h3>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            {t("유료 및 보너스 AI 토큰 묶음(Lot) 및 유효기간 관리")}
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-dashed border-neutral-200 dark:border-neutral-800 p-6 bg-neutral-50 dark:bg-neutral-950 text-center space-y-2">
        <div className="flex justify-center text-amber-500">
          <AlertCircle className="w-8 h-8" />
        </div>
        <p className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
          {t("AI 토큰 묶음 현황 및 환불 관리는 v2 자원 연결 준비 중입니다.")}
        </p>
        <p className="text-xs text-neutral-500 dark:text-neutral-400">
          {t("새로운 구독 및 토큰 분배 정책에 맞춰 업그레이드될 예정입니다.")}
        </p>
      </div>

      <div className="text-xs text-neutral-400 space-y-0.5 pt-2 border-t border-neutral-100 dark:border-neutral-800">
        <p>{t("사용 순서: 보너스(만료가 빠른 것부터) → 유료(만료가 빠른 것부터)")}</p>
        <p>{t("유료 토큰: 구매일로부터 5년 · 구매 후 7일 이내 미사용 시 전액, 그 밖에는 남은 토큰 금액의 90% 환불")}</p>
      </div>
    </div>
  );
}

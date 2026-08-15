"use client";

import React from "react";
import { Settings, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

export function CustomDashboardEmpty() {
  const { t } = useLanguage();

  return (
    <div className="bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl border border-neutral-200 dark:border-neutral-800 rounded-3xl p-10 text-center space-y-4 max-w-xl mx-auto my-8">
      <div className="w-16 h-16 bg-blue-50 dark:bg-blue-900/30 rounded-2xl flex items-center justify-center mx-auto text-blue-600 dark:text-blue-400">
        <Settings className="w-8 h-8 animate-spin-slow" />
      </div>
      <h3 className="text-xl font-bold text-neutral-900 dark:text-white">
        {t("표시할 대시보드 위젯이 없습니다")}
      </h3>
      <p className="text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed">
        {t("설정 > 대시보드 설정 메뉴에서 원하는 모듈 위젯 스위치를 켜면 맞춤형 카드 대시보드가 자동으로 구성됩니다.")}
      </p>
      <Link
        href="/settings?tab=dashboard"
        className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-sm rounded-xl transition-all shadow-md"
      >
        {t("⚙️ 대시보드 설정으로 이동")}
        <ArrowRight className="w-4 h-4" />
      </Link>
    </div>
  );
}

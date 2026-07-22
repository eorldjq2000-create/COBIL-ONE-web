"use client";

import React from "react";
import { Lock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export function HrAccessDenied() {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] p-8 text-center bg-gray-50 dark:bg-neutral-900 rounded-xl m-4 border border-gray-200 dark:border-neutral-800">
      <Lock className="w-16 h-16 text-neutral-300 dark:text-neutral-700 mb-4" />
      <h2 className="text-xl font-bold text-neutral-800 dark:text-white mb-2">{t('접근 권한이 없습니다')}</h2>
      <p className="text-neutral-500 dark:text-neutral-400 font-medium">
        {t('이 메뉴를 열람할 권한이 부여되지 않았습니다.')}<br />
        {t('최고관리자 또는 부서장에게 권한 설정을 요청하세요.')}
      </p>
    </div>
  );
}

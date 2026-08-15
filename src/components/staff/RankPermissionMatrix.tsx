"use client";

import React, { useState } from "react";
import { ShieldCheck, Save, Lock, Loader2, ChevronDown, ChevronUp } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useRankPermissionMatrix } from "./hooks/useRankPermissionMatrix";
import RankPermissionDropdownGrid from "./RankPermissionDropdownGrid";

export default function RankPermissionMatrix() {
  const { t } = useLanguage();
  const [isCollapsed, setIsCollapsed] = useState(true);

  const {
    thresholds,
    setThresholds,
    hasMismatch,
    isMigrated,
    isLoading,
    isSaving,
    canEdit,
    handleSave,
  } = useRankPermissionMatrix();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8 text-neutral-400 gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span className="text-sm">{t("권한 매트릭스 로딩 중...")}</span>
      </div>
    );
  }

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
      {/* 헤더 */}
      <div className="flex items-center justify-between px-5 py-4 bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
        <div
          className="flex items-center gap-2 cursor-pointer select-none"
          onClick={() => setIsCollapsed(prev => !prev)}
        >
          <ShieldCheck className="w-4 h-4 text-indigo-500" />
          <span className="font-bold text-sm text-neutral-900 dark:text-white">
            {t("모듈별 권한 허용 직급 기준")}
          </span>
          {!isMigrated && (
            <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 rounded-full border border-amber-200 dark:border-amber-800">
              {t("기존 설정 변환됨")}
            </span>
          )}
          {!canEdit && (
            <span className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded-full border border-neutral-200 dark:border-neutral-700">
              <Lock className="w-2.5 h-2.5" />
              {t("읽기 전용")}
            </span>
          )}
          {isCollapsed ? (
            <ChevronDown className="w-4 h-4 text-neutral-400 ml-1" />
          ) : (
            <ChevronUp className="w-4 h-4 text-neutral-400 ml-1" />
          )}
        </div>
        <div className="flex items-center gap-2">
          {canEdit && !isCollapsed && (
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg transition-colors shadow-sm"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {isSaving ? t("저장 중...") : t("저장하기")}
            </button>
          )}
        </div>
      </div>

      {/* 접힘 해제 시 모듈별 드롭다운 렌더링 */}
      {!isCollapsed && (
        <RankPermissionDropdownGrid
          thresholds={thresholds}
          setThresholds={setThresholds}
          canEdit={canEdit}
          hasMismatch={hasMismatch}
        />
      )}
    </div>
  );
}

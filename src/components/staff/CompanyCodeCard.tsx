"use client";

import React from "react";
import { Copy } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface CompanyCodeCardProps {
  company_code?: string;
  isDirectorOrAbove: boolean;
  onOpenBranchModal: () => void;
  onCopyCompanyCode: () => void;
}

export function CompanyCodeCard({
  company_code,
  isDirectorOrAbove,
  onOpenBranchModal,
  onCopyCompanyCode,
}: CompanyCodeCardProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm">
      <p className="text-xs text-gray-500 dark:text-gray-400 mb-1.5 font-bold">
        {t("회사 식별 코드 (직원 초대용)")}
      </p>
      <div className="flex items-center justify-between">
        <span className="text-2xl font-mono tracking-widest font-extrabold text-indigo-600 dark:text-indigo-400">
          {company_code}
        </span>
        <div className="flex items-center gap-2">
          {isDirectorOrAbove && (
            <button
              onClick={onOpenBranchModal}
              className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-neutral-800 dark:hover:bg-neutral-750 text-indigo-600 dark:text-indigo-300 text-xs font-bold rounded-lg transition-colors border border-indigo-100 dark:border-neutral-700"
            >
              {t("지점 개설 및 관리")}
            </button>
          )}
          <button
            onClick={onCopyCompanyCode}
            className="p-2 bg-gray-50 hover:bg-gray-100 dark:bg-neutral-800 dark:hover:bg-neutral-750 rounded-lg border border-gray-250/10 transition-colors"
            title={t("초대코드 복사")}
          >
            <Copy className="w-4 h-4 text-gray-500" />
          </button>
        </div>
      </div>
    </div>
  );
}

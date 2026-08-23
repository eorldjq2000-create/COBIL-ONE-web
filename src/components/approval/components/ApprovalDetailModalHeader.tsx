"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { X, Printer } from "lucide-react";

interface ApprovalDetailModalHeaderProps {
  docType?: string;
  title?: string;
  onClose: () => void;
}

export default function ApprovalDetailModalHeader({
  docType,
  title,
  onClose,
}: ApprovalDetailModalHeaderProps) {
  const { t } = useLanguage();

  return (
    <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850 shrink-0 bg-gray-50/50 dark:bg-neutral-950/50 print:border-b-2 print:border-black print:bg-white">
      <div className="flex items-center gap-2">
        <span className="px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-650 dark:text-indigo-400 rounded-md text-[10px] font-black print:border print:border-black print:text-black">
          {docType}
        </span>
        <h3 className="font-extrabold text-base text-gray-900 dark:text-white truncate max-w-[300px] print:text-black">
          {title}
        </h3>
      </div>

      <div className="flex items-center gap-1.5 print:hidden">
        <button
          type="button"
          onClick={() => window.print()}
          title={t("A4 인쇄 / PDF 출력") || "A4 인쇄 / PDF 출력"}
          className="p-1.5 text-gray-500 hover:text-gray-700 dark:text-neutral-400 dark:hover:text-white transition rounded-lg hover:bg-gray-100 dark:hover:bg-neutral-800 flex items-center gap-1 text-xs font-bold"
        >
          <Printer className="w-4 h-4" />
          <span className="hidden sm:inline">{t("인쇄")}</span>
        </button>
        <button
          onClick={onClose}
          className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition rounded-lg hover:bg-gray-100 dark:hover:bg-neutral-800"
        >
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

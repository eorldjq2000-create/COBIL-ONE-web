"use client";

import React from "react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

export interface FirstDataEmptyStateProps {
  isEmpty: boolean;
  message: string;
  actionLabel: string;
  href: string;
  canCreate: boolean;
}

export default function FirstDataEmptyState({
  isEmpty,
  message,
  actionLabel,
  href,
  canCreate,
}: FirstDataEmptyStateProps) {
  const { t } = useLanguage();

  if (!isEmpty) return null;

  return (
    <div
      className={
        "w-full bg-white dark:bg-zinc-800 border border-zinc-200 " +
        "dark:border-zinc-700 rounded-xl p-4 sm:p-5 mb-4 flex flex-col " +
        "sm:flex-row items-center justify-between gap-3 text-center " +
        "sm:text-left shadow-xs"
      }
    >
      <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
        {message}
      </p>
      {canCreate ? (
        <Link
          href={href}
          className={
            "inline-flex items-center justify-center px-4 py-2 text-sm " +
            "font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 " +
            "text-white transition-colors shrink-0"
          }
        >
          {actionLabel}
        </Link>
      ) : (
        <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400 shrink-0">
          {t("권한이 없어 등록할 수 없습니다. 관리자에게 권한을 요청하세요.")}
        </p>
      )}
    </div>
  );
}

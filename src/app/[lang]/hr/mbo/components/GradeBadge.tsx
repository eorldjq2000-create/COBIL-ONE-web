"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

export function GradeBadge({ grade }: { grade: string | null }) {
  const { t } = useLanguage();
  if (!grade) return null;
  let colorClass = "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300";
  if (grade === "S") colorClass = "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-800";
  else if (grade === "A") colorClass = "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800";
  else if (grade === "B") colorClass = "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-300 dark:border-blue-800";
  else if (grade === "C") colorClass = "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300 border border-orange-300 dark:border-orange-800";
  else if (grade === "D") colorClass = "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800";

  return <span className={`px-2.5 py-1 text-xs font-bold rounded-lg ${colorClass}`}>{grade} {t("등급")}</span>;
}

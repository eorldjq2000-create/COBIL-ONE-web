"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface ItemTableRowStatusBadgeProps {
  status: string;
}

export default function ItemTableRowStatusBadge({ status }: ItemTableRowStatusBadgeProps) {
  const { t } = useLanguage();

  switch (status) {
    case "GOOD":
      return <span className="px-2 py-0.5 text-xs font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 rounded-lg">{t('정상')}</span>;
    case "WARNING":
      return <span className="px-2 py-0.5 text-xs font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/40 rounded-lg">{t('부족')}</span>;
    case "OUT_OF_STOCK":
      return <span className="px-2 py-0.5 text-xs font-bold text-red-600 bg-red-50 dark:bg-red-950/40 rounded-lg">{t('품절')}</span>;
    default:
      return null;
  }
}

"use client";

import { useOfflineSyncQueueContext } from "@/contexts/OfflineSyncQueueContext";
import { AlertTriangle, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

export default function SyncCenterBanner() {
  const { pendingQueueCount } = useOfflineSyncQueueContext();
  const { t } = useLanguage();

  if (pendingQueueCount === 0) return null;

  return (
    <div className="bg-amber-500/10 border-b border-amber-500/20 text-amber-600 dark:text-amber-400">
      <div className="max-w-7xl mx-auto px-4 py-2 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-sm font-medium">
            <AlertTriangle className="w-4 h-4 animate-pulse" />
            <span className="truncate">
              {t("⚠️ 미전송 데이터 {count}건이 있습니다").replace('{count}', pendingQueueCount.toString())}
            </span>
          </div>
          <Link
            href="/settings/sync-center"
            className="flex items-center text-xs font-semibold hover:text-amber-700 dark:hover:text-amber-300 transition-colors"
          >
            {t("[상세보기]")} <ChevronRight className="w-3 h-3 ml-0.5" />
          </Link>
        </div>
      </div>
    </div>
  );
}

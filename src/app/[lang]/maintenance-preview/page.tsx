"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { AlertTriangle, Eye, ShieldAlert, Package } from "lucide-react";
import MaintenanceNoticeBanner from "@/components/layout/MaintenanceNoticeBanner";

export default function MaintenancePreviewPage() {
  const { appUser, loading } = useAuth();
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const msgFromQuery = searchParams.get("msg") || "";

  const [previewTab, setPreviewTab] = useState<"screen" | "banner">("screen");

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black">
        <Package className="w-10 h-10 text-blue-500 animate-bounce mb-3" />
        <p className="text-neutral-500 text-sm font-medium animate-pulse">
          {t("maintenance.loading_auth")}
        </p>
      </div>
    );
  }

  if (!appUser || appUser.role !== "admin") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
        <ShieldAlert className="w-14 h-14 text-red-500 mb-3" />
        <h1 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
          {t("maintenance.admin_only")}
        </h1>
        <p className="text-gray-500 text-sm max-w-sm">
          {t("maintenance.admin_only_desc")}
        </p>
      </div>
    );
  }

  const effectiveMsg =
    msgFromQuery ||
    t("maintenance.default_message");

  const sampleSchedule = {
    starts_at: new Date(Date.now() + 3600 * 1000 * 2).toISOString(),
    ends_at: new Date(Date.now() + 3600 * 1000 * 5).toISOString(),
    message: effectiveMsg,
    notice_hours_before: 24,
    status: "SCHEDULED",
  };

  return (
    <div className="min-h-screen flex flex-col bg-neutral-100 dark:bg-neutral-950">
      <header className="bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 px-4 py-2.5 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <Eye className="w-4 h-4 text-blue-500" />
          <span className="font-bold text-neutral-800 dark:text-neutral-200">
            {t("maintenance.preview_mode_title")}
          </span>
          <span className="bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 font-semibold px-2 py-0.5 rounded text-[11px]">
            {t("maintenance.admin_badge")}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setPreviewTab("screen")}
            className={`px-3 py-1 rounded-md font-semibold transition-colors ${
              previewTab === "screen"
                ? "bg-blue-600 text-white"
                : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
            }`}
          >
            {t("maintenance.preview_mode_screen")}
          </button>
          <button
            onClick={() => setPreviewTab("banner")}
            className={`px-3 py-1 rounded-md font-semibold transition-colors ${
              previewTab === "banner"
                ? "bg-blue-600 text-white"
                : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
            }`}
          >
            {t("maintenance.preview_mode_banner")}
          </button>
        </div>
      </header>

      <main className="flex-1 flex flex-col relative overflow-hidden">
        {previewTab === "banner" ? (
          <div className="w-full flex-1 flex flex-col">
            <MaintenanceNoticeBanner previewSchedule={sampleSchedule} />
            <div className="flex-1 p-6 flex flex-col items-center justify-center text-center text-neutral-400 dark:text-neutral-600 space-y-2">
              <Package className="w-12 h-12 stroke-1" />
              <p className="text-sm font-medium">
                {t("maintenance.sample_page_content")}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center bg-neutral-50 dark:bg-black p-4 text-center">
            <AlertTriangle className="w-16 h-16 text-red-500 mb-4" />
            <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
              {t("maintenance.server_maintenance_title")}
            </h1>
            <p className="text-gray-500 dark:text-gray-400 max-w-md whitespace-pre-wrap leading-relaxed">
              {effectiveMsg}
            </p>
          </div>
        )}
      </main>
    </div>
  );
}

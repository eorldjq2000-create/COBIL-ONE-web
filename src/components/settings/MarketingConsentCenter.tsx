"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Megaphone, Search, Download } from "lucide-react";
import { useMarketingConsentList } from "./marketing-consent/useMarketingConsentList";
import { MarketingStatsCards } from "./marketing-consent/MarketingStatsCards";
import { MarketingConsentTable } from "./marketing-consent/MarketingConsentTable";

export default function MarketingConsentCenter() {
  const { t } = useLanguage();
  const {
    filteredUsers,
    loading,
    totalCount,
    agreedCount,
    agreedRatio,
    currentMonthAgreedCount,
    searchKeyword,
    setSearchKeyword,
    statusFilter,
    setStatusFilter,
    handleExportExcel,
  } = useMarketingConsentList();

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-gradient-to-r from-blue-950 via-indigo-900 to-slate-900 p-6 rounded-3xl text-white shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-blue-300 text-xs font-bold uppercase tracking-wider">
            <Megaphone className="w-4 h-4 text-amber-400" />
            <span>{t("독립 관리자 툴")}</span>
          </div>
          <h2 className="text-xl font-extrabold tracking-tight">
            {t("마케팅 동의 관리 센터")}
          </h2>
          <p className="text-xs text-blue-200/80">
            {t(
              "회사 등록 사용자의 마케팅 정보 수신 동의 현황을 실시간으로 관리하고 엑셀로 추출합니다."
            )}
          </p>
        </div>

        <button
          onClick={handleExportExcel}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-blue-500 hover:bg-blue-400 text-white font-bold text-xs rounded-2xl transition-all shadow-md active:scale-95 border border-blue-400/50"
        >
          <Download className="w-4 h-4" />
          <span>{t("📢 마케팅 동의자 명단 엑셀 다운로드")}</span>
        </button>
      </div>

      {/* KPI Stats Cards */}
      <MarketingStatsCards
        totalCount={totalCount}
        agreedCount={agreedCount}
        agreedRatio={agreedRatio}
        currentMonthAgreedCount={currentMonthAgreedCount}
      />

      {/* Control Bar: Filter Tabs & Search */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 p-4 rounded-2xl shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-xl w-full sm:w-auto">
          <button
            onClick={() => setStatusFilter("ALL")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === "ALL"
                ? "bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs"
                : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            }`}
          >
            {t("전체")} ({totalCount})
          </button>

          <button
            onClick={() => setStatusFilter("AGREED")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === "AGREED"
                ? "bg-emerald-500 text-white shadow-xs"
                : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            }`}
          >
            {t("동의자만")} ({agreedCount})
          </button>

          <button
            onClick={() => setStatusFilter("DISAGREED")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
              statusFilter === "DISAGREED"
                ? "bg-neutral-700 text-white shadow-xs"
                : "text-neutral-500 hover:text-neutral-900 dark:hover:text-white"
            }`}
          >
            {t("미동의자")} ({totalCount - agreedCount})
          </button>
        </div>

        {/* Search Bar */}
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchKeyword}
            onChange={(e) => setSearchKeyword(e.target.value)}
            placeholder={t("성명 또는 이메일 검색...")}
            className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* Dedicated Marketing List Table */}
      <MarketingConsentTable loading={loading} users={filteredUsers} />
    </div>
  );
}

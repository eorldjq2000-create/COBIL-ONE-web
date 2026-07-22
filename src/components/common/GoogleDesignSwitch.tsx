"use client";

import React from "react";
import { useDesignMode } from "@/contexts/DesignModeContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { Smartphone, Monitor, Sparkles } from "lucide-react";

export default function GoogleDesignSwitch() {
  const { designMode, toggleDesignMode, mounted } = useDesignMode();
  const { t } = useLanguage();

  if (!mounted) {
    return (
      <div className="w-24 h-9 bg-neutral-100 dark:bg-neutral-800 rounded-full animate-pulse"></div>
    );
  }

  const isLiquid = designMode === "liquid-glass";

  return (
    <button
      onClick={toggleDesignMode}
      title={isLiquid ? t('클래식 데스크탑 뷰로 전환') : t('모바일 Liquid Glass 뷰로 전환')}
      className={`relative inline-flex items-center h-9 rounded-full p-1 transition-all duration-300 shadow-inner group border border-neutral-200/80 dark:border-neutral-700/80 ${
        isLiquid
          ? "bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white shadow-blue-500/20"
          : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300"
      }`}
    >
      {/* Background Track Icons */}
      <div className="flex items-center justify-between w-full px-2.5 gap-2 text-[11px] font-bold tracking-tight">
        <span className={`flex items-center gap-1 transition-opacity duration-200 ${isLiquid ? "opacity-100 font-extrabold" : "opacity-40"}`}>
          <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-spin-slow" />
          <span>{t('Liquid Glass')}</span>
        </span>
        <span className={`flex items-center gap-1 transition-opacity duration-200 ${!isLiquid ? "opacity-100 font-extrabold" : "opacity-40"}`}>
          <Monitor className="w-3.5 h-3.5" />
          <span>{t('Web Classic')}</span>
        </span>
      </div>

      {/* Google Switch Knob / Thumb */}
      <div
        className={`absolute top-1 w-7 h-7 rounded-full bg-white dark:bg-neutral-900 shadow-md flex items-center justify-center transition-all duration-300 ease-out transform group-active:scale-90 ${
          isLiquid ? "left-1 translate-x-[92px]" : "left-1 translate-x-0"
        }`}
      >
        {isLiquid ? (
          <Smartphone className="w-4 h-4 text-purple-600" />
        ) : (
          <Monitor className="w-4 h-4 text-neutral-600 dark:text-neutral-300" />
        )}
      </div>
    </button>
  );
}

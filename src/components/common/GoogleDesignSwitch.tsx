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
    <div className="inline-flex items-center bg-neutral-200/70 dark:bg-neutral-800 p-1 rounded-full border border-neutral-300 dark:border-neutral-700 shadow-inner gap-1">
      <button
        type="button"
        onClick={() => toggleDesignMode()}
        className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black transition-all duration-200 ${
          isLiquid
            ? "bg-gradient-to-r from-blue-600 to-purple-600 text-white shadow-md shadow-blue-500/20 scale-105"
            : "text-neutral-500 dark:text-neutral-400 hover:text-neutral-800 dark:hover:text-white"
        }`}
      >
        <Sparkles className={`w-3.5 h-3.5 ${isLiquid ? "text-amber-300 animate-pulse" : "text-neutral-400"}`} />
        <span>{t('Liquid Glass')}</span>
      </button>

      <button
        type="button"
        onClick={() => toggleDesignMode()}
        className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black transition-all duration-200 ${
          !isLiquid
            ? "bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-md border border-neutral-200 dark:border-neutral-700 scale-105"
            : "text-white/70 hover:text-white"
        }`}
      >
        <Monitor className={`w-3.5 h-3.5 ${!isLiquid ? "text-blue-600 dark:text-blue-400" : "text-white/60"}`} />
        <span>{t('Web Classic')}</span>
      </button>
    </div>
  );
}

"use client";

import React from "react";
import { useDesignMode } from "@/contexts/DesignModeContext";
import { Sparkles, Monitor } from "lucide-react";

export default function GoogleDesignSwitch() {
  const { designMode, setDesignMode, mounted } = useDesignMode();

  if (!mounted) return null;

  const isLiquid = designMode === "liquid-glass";

  return (
    <div className="relative inline-flex items-center p-1 rounded-full bg-neutral-200/80 dark:bg-neutral-800/80 backdrop-blur-xl border border-neutral-300/50 dark:border-neutral-700/50 shadow-inner transition-all duration-300 select-none">
      {/* 캡슐 토글 버튼: Apple Liquid Glass */}
      <button
        type="button"
        onClick={() => setDesignMode("liquid-glass")}
        className={`relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-black transition-all duration-300 ${
          isLiquid
            ? "bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white shadow-lg shadow-indigo-500/30 scale-105"
            : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
        }`}
      >
        <Sparkles className={`w-3.5 h-3.5 ${isLiquid ? "animate-pulse" : ""}`} />
        <span>Apple Liquid Glass</span>
      </button>

      {/* 캡슐 토글 버튼: Classic Web */}
      <button
        type="button"
        onClick={() => setDesignMode("classic-desktop")}
        className={`relative z-10 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all duration-300 ${
          !isLiquid
            ? "bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-md scale-105"
            : "text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white"
        }`}
      >
        <Monitor className="w-3.5 h-3.5" />
        <span>Web Classic</span>
      </button>
    </div>
  );
}

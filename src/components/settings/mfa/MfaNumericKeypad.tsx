"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface MfaNumericKeypadProps {
  onAppend: (digit: string) => void;
  onClear: () => void;
  onBackspace: () => void;
}

export function MfaNumericKeypad({
  onAppend,
  onClear,
  onBackspace,
}: MfaNumericKeypadProps) {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-3 gap-2 mt-3">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onAppend(n)}
          className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-lg font-semibold text-neutral-800 dark:text-neutral-200 transition"
        >
          {n}
        </button>
      ))}
      <button
        type="button"
        onClick={onClear}
        className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-xs font-semibold text-neutral-500 dark:text-neutral-400 transition"
      >
        {t("지우기")}
      </button>
      <button
        type="button"
        onClick={() => onAppend("0")}
        className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-lg font-semibold text-neutral-800 dark:text-neutral-200 transition"
      >
        0
      </button>
      <button
        type="button"
        onClick={onBackspace}
        className="py-3 bg-neutral-100 dark:bg-neutral-800 hover:bg-neutral-200 dark:hover:bg-neutral-700 rounded-xl text-xs font-semibold text-neutral-500 dark:text-neutral-400 transition"
      >
        ←
      </button>
    </div>
  );
}

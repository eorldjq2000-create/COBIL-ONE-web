"use client";

import React, { useEffect, useState } from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useTheme } from "next-themes";

type ThemeMode = 'light' | 'dark' | 'system';

export default function ThemeSegmentToggle() {
  const { t } = useLanguage();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const currentTheme = mounted ? (theme as ThemeMode) : undefined;

  return (
    <div className="flex items-center bg-gray-100 dark:bg-neutral-800 p-1 rounded-xl border border-gray-200 dark:border-neutral-700">
      <button
        onClick={() => setTheme('light')}
        title={t('라이트 모드')}
        aria-label={t('라이트 모드로 전환')}
        className={`p-1.5 rounded-lg transition-all ${
          currentTheme === 'light'
            ? 'bg-white text-amber-500 shadow-sm font-bold'
            : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200'
        }`}
      >
        <Sun className="w-3.5 h-3.5" />
      </button>

      <button
        onClick={() => setTheme('dark')}
        title={t('다크 모드')}
        aria-label={t('다크 모드로 전환')}
        className={`p-1.5 rounded-lg transition-all ${
          currentTheme === 'dark'
            ? 'bg-neutral-900 text-indigo-400 shadow-sm font-bold'
            : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200'
        }`}
      >
        <Moon className="w-3.5 h-3.5" />
      </button>

      <button
        onClick={() => setTheme('system')}
        title={t('시스템 모드')}
        aria-label={t('시스템 모드로 전환')}
        className={`p-1.5 rounded-lg transition-all ${
          currentTheme === 'system'
            ? 'bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-300 shadow-sm font-bold'
            : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200'
        }`}
      >
        <Monitor className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

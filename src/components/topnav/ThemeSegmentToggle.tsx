"use client";

import React, { useEffect, useState } from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

type ThemeMode = 'light' | 'dark' | 'system';

export default function ThemeSegmentToggle() {
    const { t } = useLanguage();
  const [theme, setTheme] = useState<ThemeMode>('system');

  useEffect(() => {
    const saved = (localStorage.getItem('theme_preference') as ThemeMode) || 'system';
    setTheme(saved);
    applyTheme(saved);
  }, []);

  const applyTheme = (mode: ThemeMode) => {
    localStorage.setItem('theme_preference', mode);
    setTheme(mode);

    if (mode === 'dark') {
      document.documentElement.classList.add('dark');
    } else if (mode === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (prefersDark) {
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }
    }
  };

  return (
    <div className="flex items-center bg-gray-100 dark:bg-neutral-800 p-1 rounded-xl border border-gray-200 dark:border-neutral-700">
      <button
        onClick={() => applyTheme('light')}
        title={t('라이트 모드')}
        aria-label={t('라이트 모드로 전환')}
        className={`p-1.5 rounded-lg transition-all ${
          theme === 'light'
            ? 'bg-white text-amber-500 shadow-sm font-bold'
            : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200'
        }`}
      >
        <Sun className="w-3.5 h-3.5" />
      </button>

      <button
        onClick={() => applyTheme('dark')}
        title={t('다크 모드')}
        aria-label={t('다크 모드로 전환')}
        className={`p-1.5 rounded-lg transition-all ${
          theme === 'dark'
            ? 'bg-neutral-900 text-indigo-400 shadow-sm font-bold'
            : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200'
        }`}
      >
        <Moon className="w-3.5 h-3.5" />
      </button>

      <button
        onClick={() => applyTheme('system')}
        title={t('시스템 모드')}
        aria-label={t('시스템 모드로 전환')}
        className={`p-1.5 rounded-lg transition-all ${
          theme === 'system'
            ? 'bg-white dark:bg-neutral-900 text-indigo-600 dark:text-indigo-300 shadow-sm font-bold'
            : 'text-gray-400 hover:text-gray-600 dark:hover:text-gray-200'
        }`}
      >
        <Monitor className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

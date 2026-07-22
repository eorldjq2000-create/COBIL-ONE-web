"use client"

import React from 'react'
import { Sun, Moon, Monitor } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";

interface ThemeSettingsSectionProps {
  theme: string | undefined
  setTheme: (v: string) => void
}

export default function ThemeSettingsSection({
  theme,
  setTheme
}: ThemeSettingsSectionProps) {
    const { t } = useLanguage();
  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
        {t('테마 설정')}</h2>
      <div className="flex gap-4">
        <button 
          onClick={() => setTheme("light")} 
          className={`flex-1 p-4 rounded-xl border flex flex-col items-center gap-2 transition-colors ${theme === "light" ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400" : "border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"}`}
        >
          <Sun className="w-6 h-6" />
          <span className="font-medium">{t('라이트 모드')}</span>
        </button>
        <button 
          onClick={() => setTheme("dark")} 
          className={`flex-1 p-4 rounded-xl border flex flex-col items-center gap-2 transition-colors ${theme === "dark" ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400" : "border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"}`}
        >
          <Moon className="w-6 h-6" />
          <span className="font-medium">{t('다크 모드')}</span>
        </button>
        <button 
          onClick={() => setTheme("system")} 
          className={`flex-1 p-4 rounded-xl border flex flex-col items-center gap-2 transition-colors ${theme === "system" ? "border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400" : "border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/50"}`}
        >
          <Monitor className="w-6 h-6" />
          <span className="font-medium">{t('시스템 설정')}</span>
        </button>
      </div>
    </section>
  )
}

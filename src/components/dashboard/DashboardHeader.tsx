"use client"

import { Navigation, Sparkles } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface DashboardHeaderProps {
  companyName: string
  weather: { temp: number; status: string; location: string } | null
  aiTokens?: number
}

export default function DashboardHeader({ companyName, weather, aiTokens = 10000 }: DashboardHeaderProps) {
  const { t } = useLanguage()

  return (
    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 w-full px-1">
      <div className="flex items-center gap-2">
        <Sparkles className="w-5.5 h-5.5 text-blue-500 animate-pulse" />
        <h1 className="text-lg font-black text-neutral-850 dark:text-white">
          {companyName || "COBIL-ONE"} {t('dash.headerSuffix') || "대시보드"}
        </h1>
        {weather && (
          <span className="ml-2 px-3 py-1 bg-blue-50 dark:bg-neutral-800 text-blue-700 dark:text-blue-300 font-bold rounded-full text-xs flex items-center gap-1.5 border border-blue-200 dark:border-neutral-700 shadow-sm">
            <Navigation className="w-3 h-3 text-blue-500 rotate-45 shrink-0" />
            <span key={`${weather.location}_${weather.temp}_${weather.status}`} className="weather-text-fade">
              {weather.location} {weather.temp}°C ({weather.status})
            </span>
          </span>
        )}
      </div>

      {/* 이모지 없이 정돈된 컴팩트 AI 토큰 잔여 배지 */}
      <div className="flex items-center gap-2 px-3 py-1 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl text-xs font-bold shadow-sm">
        <span className="text-neutral-500 dark:text-neutral-400">{t('AI 잔여 토큰:')}</span>
        <span className="text-purple-600 dark:text-purple-400 font-mono font-black text-sm">
          {aiTokens.toLocaleString()} Tokens
        </span>
      </div>
    </div>
  )
}

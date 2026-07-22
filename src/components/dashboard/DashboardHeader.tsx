"use client"

import { Navigation, Sparkles } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"

interface DashboardHeaderProps {
  companyName: string
  weather: { temp: number; status: string; location: string } | null
}

export default function DashboardHeader({ companyName, weather }: DashboardHeaderProps) {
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
    </div>
  )
}

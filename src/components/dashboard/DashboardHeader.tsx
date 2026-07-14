"use client"

import { Navigation, Sparkles } from "lucide-react"

interface DashboardHeaderProps {
  companyName: string
  weather: { temp: number; status: string; location: string } | null
}

export default function DashboardHeader({ companyName, weather }: DashboardHeaderProps) {
  return (
    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white dark:bg-neutral-900 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <div className="flex items-center gap-2">
        <Sparkles className="w-6 h-6 text-blue-500 animate-pulse" />
        <h1 className="text-xl font-bold text-neutral-900 dark:text-white">
          {companyName || "COBIL"} 대시보드
        </h1>
        {weather && (
          <span className="ml-2 px-3 py-1 bg-blue-50/70 dark:bg-neutral-800 text-blue-600 dark:text-blue-400 font-bold rounded-full text-xs flex items-center gap-1 shadow-sm border border-blue-100/50 dark:border-neutral-700">
            <Navigation className="w-3 h-3 text-blue-500 rotate-45 shrink-0" />
            <span key={`${weather.location}_${weather.temp}_${weather.status}`} className="weather-text-fade">
              현지 {weather.temp}°C ({weather.status})
            </span>
          </span>
        )}
      </div>
    </div>
  )
}

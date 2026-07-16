"use client"

import { Navigation, Sparkles } from "lucide-react"

interface DashboardHeaderProps {
  companyName: string
  weather: { temp: number; status: string; location: string } | null
}

export default function DashboardHeader({ companyName, weather }: DashboardHeaderProps) {
  return (
    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 w-full px-1">
      <div className="flex items-center gap-2">
        <Sparkles className="w-5.5 h-5.5 text-blue-500 animate-pulse" />
        <h1 className="text-lg font-black text-neutral-850 dark:text-white">
          {companyName || "COBIL-ONE"} 대시보드
        </h1>
        {weather && (
          <span className="ml-2 px-2.5 py-0.5 bg-blue-50/70 dark:bg-neutral-850 text-blue-600 dark:text-blue-400 font-bold rounded-full text-[10px] flex items-center gap-1 border border-blue-100/30 dark:border-neutral-700">
            <Navigation className="w-2.5 h-2.5 text-blue-500 rotate-45 shrink-0" />
            <span key={`${weather.location}_${weather.temp}_${weather.status}`} className="weather-text-fade">
              {weather.location} {weather.temp}°C ({weather.status})
            </span>
          </span>
        )}
      </div>
    </div>
  )
}

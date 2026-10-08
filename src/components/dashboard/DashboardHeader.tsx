"use client"

import { Navigation, Sparkles, Clock, LogIn } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { useState, useEffect } from "react"
import { useHrDashboard } from "@/hooks/useHrDashboard"
import { KOREA_WEATHER_REGIONS } from "@/lib/weather/regions"

interface DashboardHeaderProps {
  companyName: string
  weather: { temp: number; status: string; location: string } | null
  aiTokens?: number
  region?: string
  setRegion?: (region: string) => void
}

export default function DashboardHeader({
  companyName,
  weather,
  aiTokens = 10000,
  region,
  setRegion,
}: DashboardHeaderProps) {
  const { t } = useLanguage()
  const { handleCheckIn } = useHrDashboard()

  const [mounted, setMounted] = useState(false)
  const [kstTime, setKstTime] = useState("")

  useEffect(() => {
    setMounted(true)
    const interval = setInterval(() => {
      const now = new Date()
      // KST (UTC+9) 강제 포맷팅
      const formatter = new Intl.DateTimeFormat('ko-KR', {
        timeZone: 'Asia/Seoul',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false
      })
      setKstTime(formatter.format(now))
    }, 1000)
    
    return () => clearInterval(interval)
  }, [])

  return (
    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 w-full px-1">
      <div className="flex items-center gap-2 flex-wrap">
        <Sparkles className="w-5.5 h-5.5 text-blue-500 animate-pulse" />
        <h1 className="text-lg font-black text-neutral-850 dark:text-white">
          {companyName || "COBIL-ONE"} {t('dash.headerSuffix') || "대시보드"}
        </h1>
        {weather && (
          <div className="ml-2 flex items-center gap-1.5">
            <span className="px-3 py-1 bg-blue-50 dark:bg-neutral-800 text-blue-700 dark:text-blue-300 font-bold rounded-full text-xs flex items-center gap-1.5 border border-blue-200 dark:border-neutral-700 shadow-sm">
              <Navigation className="w-3 h-3 text-blue-500 rotate-45 shrink-0" />
              <span key={`${weather.location}_${weather.temp}_${weather.status}`} className="weather-text-fade">
                {weather.location} {weather.temp}°C ({weather.status})
              </span>
            </span>
            {region && setRegion && (
              <select
                aria-label={t('날씨 지역')}
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="text-xs bg-white dark:bg-neutral-800 border border-blue-200 dark:border-neutral-700 rounded-lg px-2 py-1 font-medium text-neutral-700 dark:text-neutral-300 outline-none focus:border-blue-500 cursor-pointer"
              >
                {KOREA_WEATHER_REGIONS.map((r) => (
                  <option key={r.code} value={r.code}>
                    {r.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        {/* KST 시계 및 출퇴근 위젯 */}
        <div 
          className="flex items-center gap-2 px-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm"
          suppressHydrationWarning
        >
          <Clock className="w-4 h-4 text-blue-500" />
          <span className="text-sm font-bold font-mono text-neutral-800 dark:text-neutral-200" suppressHydrationWarning>
            {mounted ? kstTime : "00:00:00"}
          </span>
          <div className="w-px h-4 bg-neutral-300 dark:bg-neutral-700 mx-1"></div>
          <button 
            onClick={handleCheckIn}
            className="flex items-center gap-1 text-xs font-bold text-green-600 dark:text-green-400 hover:text-green-700 transition-colors"
          >
            <LogIn className="w-3.5 h-3.5" />
            {t('출퇴근')}
          </button>
        </div>

        {/* 이모지 없이 정돈된 컴팩트 AI 토큰 잔여 배지 */}
        <div className="flex items-center gap-2 px-3 py-1.5 bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 rounded-xl text-xs font-bold shadow-sm">
          <span className="text-neutral-500 dark:text-neutral-400">{t('AI 잔여 토큰:')}</span>
          <span className="text-purple-600 dark:text-purple-400 font-mono font-black text-sm">
            {aiTokens.toLocaleString()} Tokens
          </span>
        </div>
      </div>
    </div>
  )
}

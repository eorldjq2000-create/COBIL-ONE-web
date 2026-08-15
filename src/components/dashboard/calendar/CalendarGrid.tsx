"use client"

import React from "react"
import { useLanguage } from "@/contexts/LanguageContext"
import { DASHBOARD_CALENDAR_COLORS, type DashboardCalendarEvent } from "./types"

interface CalendarGridProps {
  year: number
  month: number
  weeks: (number | null)[][]
  dayNames: string[]
  events: DashboardCalendarEvent[]
  onDayClick: (day: number) => void
}

export function CalendarGrid({
  year,
  month,
  weeks,
  dayNames,
  events,
  onDayClick,
}: CalendarGridProps) {
  const { t } = useLanguage()

  return (
    <div className="w-full border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
      <div className="grid grid-cols-7 bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800">
        {dayNames.map((name, i) => (
          <div
            key={name}
            className={`py-3 text-center text-sm font-bold ${
              i === 0 ? "text-red-500" : i === 6 ? "text-blue-500" : "text-neutral-500 dark:text-neutral-400"
            }`}
          >
            {name}
          </div>
        ))}
      </div>

      <div className="divide-y divide-neutral-200 dark:divide-neutral-800 bg-white dark:bg-neutral-900">
        {weeks.map((week, wIdx) => (
          <div key={wIdx} className="grid grid-cols-7 divide-x divide-neutral-200 dark:divide-neutral-800">
            {week.map((day, dIdx) => {
              if (day === null) {
                return <div key={`empty-${wIdx}-${dIdx}`} className="min-h-[100px] bg-neutral-50/50 dark:bg-neutral-950/50"></div>
              }

              const dateStr = `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
              const dayEvents = events
                .filter(e => {
                  const end = e.end_date || e.date
                  return dateStr >= e.date && dateStr <= end
                })
                .sort((a, b) => {
                  if (a.date === b.date) {
                    const aEnd = a.end_date || a.date
                    const bEnd = b.end_date || b.date
                    return aEnd > bEnd ? -1 : 1
                  }
                  return a.date > b.date ? 1 : -1
                })
              const isToday = new Date().toDateString() === new Date(year, month, day).toDateString()

              return (
                <div
                  key={day}
                  onClick={() => onDayClick(day)}
                  className="min-h-[100px] p-2 hover:bg-blue-50/50 dark:hover:bg-blue-900/10 cursor-pointer transition-colors relative group"
                >
                  <div
                    className={`text-sm font-medium w-7 h-7 flex items-center justify-center rounded-full mb-1 ${
                      isToday
                        ? "bg-blue-600 text-white shadow-md"
                        : dIdx === 0
                        ? "text-red-500"
                        : dIdx === 6
                        ? "text-blue-500"
                        : "text-neutral-700 dark:text-neutral-300"
                    }`}
                  >
                    {day}
                  </div>

                  <div className="space-y-1">
                    {dayEvents.slice(0, 3).map(ev => {
                      const colorObj = DASHBOARD_CALENDAR_COLORS.find(c => c.id === ev.color) || DASHBOARD_CALENDAR_COLORS[0]
                      const endStr = ev.end_date || ev.date
                      const isStart = dateStr === ev.date || dIdx === 0
                      const isEnd = dateStr === endStr || dIdx === 6
                      const leftClass = isStart ? "rounded-l" : "rounded-l-none -ml-2 pl-2"
                      const rightClass = isEnd ? "rounded-r" : "rounded-r-none -mr-2 pr-2"

                      return (
                        <div
                          key={ev.id}
                          className={`text-[10px] py-0.5 text-white truncate z-10 relative ${colorObj.className} ${leftClass} ${rightClass} px-1.5`}
                        >
                          {isStart ? ev.title : "\u00A0"}
                        </div>
                      )
                    })}
                    {dayEvents.length > 3 && (
                      <div className="text-[10px] text-neutral-500 font-medium pl-1">
                        +{dayEvents.length - 3}{t("개 더보기")}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

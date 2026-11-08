"use client"

import { useState } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon } from "lucide-react"
import { getPlanLimits } from "@/lib/planLimits"
import { useLanguage } from "@/contexts/LanguageContext"
import { useFeatureFlags } from "@/contexts/FeatureFlagContext"
import { useCompanyEvents } from "@/hooks/useCompanyEvents"
import { useCollaborationV2 } from "@/components/collaboration/CollaborationV2Provider"
import { buildCalendarWeeks } from "./dashboard/calendar/buildCalendarWeeks"
import type { DashboardCalendarEvent } from "./dashboard/calendar/types"
import { CalendarGrid } from "./dashboard/calendar/CalendarGrid"
import { CalendarEventFormModal } from "./dashboard/calendar/CalendarEventFormModal"
import { PlanUpgradeModal } from "./dashboard/calendar/PlanUpgradeModal"

export default function DashboardCalendar() {
  const { t } = useLanguage()
  const { appUser } = useAuth()
  const scope = useCollaborationV2()
  const { isDemoMode } = useFeatureFlags()
  const { allEvents: events, saveEvent, deleteEvent } = useCompanyEvents()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [activeTab, setActiveTab] = useState<"my" | "branch">("my")
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)

  const planLimits = getPlanLimits(appUser)
  const canUseIntegrated = planLimits.planName !== "프리(무료)"

  // Modal state
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [newEventTitle, setNewEventTitle] = useState("")
  const [newEventDesc, setNewEventDesc] = useState("")
  const [newEventStartDate, setNewEventStartDate] = useState("")
  const [newEventEndDate, setNewEventEndDate] = useState("")
  const [newEventColor, setNewEventColor] = useState("blue")
  const [editingEventId, setEditingEventId] = useState<string | null>(null)

  const prevMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))
  const nextMonth = () => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))

  const handleDayClick = (day: number) => {
    const dateStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`
    setSelectedDate(dateStr); setNewEventStartDate(dateStr); setNewEventEndDate(dateStr)
    setEditingEventId(null); setNewEventTitle(""); setNewEventDesc(""); setNewEventColor("blue")
    setIsModalOpen(true)
  }

  const handleEditClick = (ev: DashboardCalendarEvent) => {
    setEditingEventId(ev.id); setNewEventTitle(ev.title); setNewEventDesc(ev.description || "")
    setNewEventStartDate(ev.date); setNewEventEndDate(ev.end_date || ev.date); setNewEventColor(ev.color)
  }

  const handleCancelEdit = () => {
    setEditingEventId(null); setNewEventTitle(""); setNewEventDesc("")
    setNewEventStartDate(selectedDate || ""); setNewEventEndDate(selectedDate || ""); setNewEventColor("blue")
  }

  const handleSaveEvent = async () => {
    const success = await saveEvent({
      eventId: editingEventId,
      title: newEventTitle,
      description: newEventDesc,
      startDate: newEventStartDate,
      endDate: newEventEndDate,
      color: newEventColor,
    })
    if (success) {
      if (editingEventId) setEditingEventId(null)
      setNewEventTitle("")
      setNewEventDesc("")
      setNewEventStartDate(selectedDate || "")
      setNewEventEndDate(selectedDate || "")
      setNewEventColor("blue")
      setIsModalOpen(false)
    }
  }

  const handleDeleteEvent = async (eventId: string) => {
    await deleteEvent(eventId)
  }

  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const weeks = buildCalendarWeeks(year, month)
  const dayNames = ["일", "월", "화", "수", "목", "금", "토"]

  const filteredEvents = (events as (DashboardCalendarEvent & { organizer_id?: string })[]).filter(e => {
    if (activeTab === "branch") return false
    const organizerId = e.organizer_id ?? e.created_by
    return Boolean(scope.memberId && organizerId === scope.memberId)
  })

  const selectedDateEvents = filteredEvents.filter(e => {
    const end = e.end_date || e.date
    return selectedDate && selectedDate >= e.date && selectedDate <= end
  })

  return (
    <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm overflow-y-auto" style={{ maxHeight: "calc(100vh - 220px)" }}>
      {/* Tabs */}
      <div className="flex border-b border-neutral-200 dark:border-neutral-800 mb-6 gap-6">
        <button
          onClick={() => setActiveTab("my")}
          className={`pb-3 text-sm font-bold border-b-2 transition-colors ${activeTab === "my" ? "border-blue-500 text-blue-600 dark:text-blue-400" : "border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"}`}
        >
          {t("개인 달력")}
        </button>
        <button
          onClick={() => {
            if (canUseIntegrated) setActiveTab("branch")
            else setShowUpgradeModal(true)
          }}
          className={`pb-3 text-sm font-bold border-b-2 transition-colors flex items-center gap-1 ${activeTab === "branch" ? "border-blue-500 text-blue-600 dark:text-blue-400" : "border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300"}`}
        >
          {t("지점 달력")}{!canUseIntegrated && <span className="ml-1 w-4 h-4 flex items-center justify-center bg-amber-100 text-amber-600 rounded-full text-[10px]">🔒</span>}
        </button>
      </div>

      {/* Calendar Header */}
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold flex items-center gap-2 text-neutral-900 dark:text-neutral-100">
          <CalendarIcon className="w-6 h-6 text-blue-500" />
          {activeTab === "my" ? t("내 캘린더") : t("지점 캘린더")}
        </h2>
        <div className="flex items-center gap-4">
          <button onClick={prevMonth} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-lg font-bold min-w-[100px] text-center">
            {year}{t("년")}{month + 1}{t("월")}
          </span>
          <button onClick={nextMonth} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {activeTab === "branch" ? (
        <div className="py-12 text-center text-neutral-500 font-medium">
          {t("지점 달력은 준비 중입니다.")}
        </div>
      ) : (
        <CalendarGrid
          year={year}
          month={month}
          weeks={weeks}
          dayNames={dayNames}
          events={filteredEvents as DashboardCalendarEvent[]}
          onDayClick={handleDayClick}
        />
      )}

      <CalendarEventFormModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        selectedDate={selectedDate}
        selectedDateEvents={selectedDateEvents}
        editingEventId={editingEventId}
        newEventTitle={newEventTitle}
        setNewEventTitle={setNewEventTitle}
        newEventDesc={newEventDesc}
        setNewEventDesc={setNewEventDesc}
        newEventStartDate={newEventStartDate}
        setNewEventStartDate={setNewEventStartDate}
        newEventEndDate={newEventEndDate}
        setNewEventEndDate={setNewEventEndDate}
        newEventColor={newEventColor}
        setNewEventColor={setNewEventColor}
        onEditClick={handleEditClick}
        onCancelEdit={handleCancelEdit}
        onSaveEvent={handleSaveEvent}
        onDeleteEvent={handleDeleteEvent}
      />

      <PlanUpgradeModal
        isOpen={showUpgradeModal}
        onClose={() => setShowUpgradeModal(false)}
      />
    </section>
  )
}

"use client"

import React from "react"
import { Calendar as CalendarIcon, Plus, Trash2, X, Pencil } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { DASHBOARD_CALENDAR_COLORS, type DashboardCalendarEvent } from "./types"
import ModalPortal from '@/components/common/ModalPortal';

interface CalendarEventFormModalProps {
  isOpen: boolean
  onClose: () => void
  selectedDate: string | null
  selectedDateEvents: DashboardCalendarEvent[]
  editingEventId: string | null
  newEventTitle: string
  setNewEventTitle: (title: string) => void
  newEventDesc: string
  setNewEventDesc: (desc: string) => void
  newEventStartDate: string
  setNewEventStartDate: (date: string) => void
  newEventEndDate: string
  setNewEventEndDate: (date: string) => void
  newEventColor: string
  setNewEventColor: (color: string) => void
  onEditClick: (ev: DashboardCalendarEvent) => void
  onCancelEdit: () => void
  onSaveEvent: () => Promise<void> | void
  onDeleteEvent: (id: string) => Promise<void> | void
}

export function CalendarEventFormModal({
  isOpen,
  onClose,
  selectedDate,
  selectedDateEvents,
  editingEventId,
  newEventTitle,
  setNewEventTitle,
  newEventDesc,
  setNewEventDesc,
  newEventStartDate,
  setNewEventStartDate,
  newEventEndDate,
  setNewEventEndDate,
  newEventColor,
  setNewEventColor,
  onEditClick,
  onCancelEdit,
  onSaveEvent,
  onDeleteEvent,
}: CalendarEventFormModalProps) {
  const { t } = useLanguage()

  if (!isOpen) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl flex flex-col max-h-[90vh]">
        <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
          <h3 className="text-lg font-bold flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-blue-500" />
            {selectedDate} {t("일정")}
          </h3>
          <button onClick={onClose} className="p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 flex-1 overflow-y-auto space-y-4 bg-neutral-50 dark:bg-neutral-950">
          {/* Existing Events */}
          {selectedDateEvents.length === 0 ? (
            <div className="text-center py-8 text-neutral-400 text-sm">{t("등록된 일정이 없습니다.")}</div>
          ) : (
            <div className="space-y-2">
              {selectedDateEvents.map(ev => {
                const colorObj = DASHBOARD_CALENDAR_COLORS.find(c => c.id === ev.color) || DASHBOARD_CALENDAR_COLORS[0]
                return (
                  <div key={ev.id} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-3 rounded-xl shadow-sm flex items-start gap-3">
                    <div className={`w-3 h-3 rounded-full mt-1.5 shrink-0 ${colorObj.className}`}></div>
                    <div className="flex-1">
                      <h4 className="font-bold text-sm text-neutral-900 dark:text-neutral-100">{ev.title}</h4>
                      <p className="text-[10px] font-medium text-neutral-400 mt-0.5">
                        {ev.date} {ev.end_date && ev.end_date !== ev.date && `~ ${ev.end_date}`}
                      </p>
                      {ev.description && <p className="text-xs text-neutral-500 mt-1">{ev.description}</p>}
                      <p className="text-[10px] text-neutral-400 mt-2">{t("작성자:")}{ev.created_by}</p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => onEditClick(ev)}
                        className="p-1.5 text-neutral-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-md transition-colors"
                        title={t("수정")}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onDeleteEvent(ev.id)}
                        className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                        title={t("삭제")}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Add New Event Form */}
        <div className="p-4 border-t border-neutral-100 dark:border-neutral-800 bg-white dark:bg-neutral-900 rounded-b-2xl">
          <h4 className="font-bold text-sm mb-3 flex items-center gap-1">
            {editingEventId ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {editingEventId ? t("일정 수정") : t("새 일정 추가")}
          </h4>
          <div className="space-y-3">
            <input
              type="text"
              placeholder={t("일정 제목")}
              value={newEventTitle}
              onChange={e => setNewEventTitle(e.target.value)}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent focus:ring-2 focus:ring-blue-500 outline-none"
            />
            <input
              type="text"
              placeholder={t("상세 내용 (선택)")}
              value={newEventDesc}
              onChange={e => setNewEventDesc(e.target.value)}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent focus:ring-2 focus:ring-blue-500 outline-none"
            />
            <div className="flex items-center gap-4">
              <div className="flex-1 flex items-center gap-2">
                <span className="text-sm font-medium text-neutral-600 dark:text-neutral-400 shrink-0">{t("시작일:")}</span>
                <input
                  type="date"
                  value={newEventStartDate}
                  onChange={e => {
                    setNewEventStartDate(e.target.value)
                    if (e.target.value > newEventEndDate) setNewEventEndDate(e.target.value)
                  }}
                  className="w-full px-2 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded text-sm bg-transparent focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-neutral-100"
                />
              </div>
              <div className="flex-1 flex items-center gap-2">
                <span className="text-sm font-medium text-neutral-600 dark:text-neutral-400 shrink-0">{t("종료일:")}</span>
                <input
                  type="date"
                  value={newEventEndDate}
                  min={newEventStartDate || undefined}
                  onChange={e => setNewEventEndDate(e.target.value)}
                  className="w-full px-2 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded text-sm bg-transparent focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-neutral-100"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 mt-2">
              {DASHBOARD_CALENDAR_COLORS.map(c => (
                <button
                  key={c.id}
                  onClick={() => setNewEventColor(c.id)}
                  className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${c.className} ${newEventColor === c.id ? "ring-2 ring-offset-2 ring-neutral-400 dark:ring-offset-neutral-900 scale-110" : ""}`}
                  title={t(c.label)}
                />
              ))}
              <div className="ml-auto flex items-center gap-2">
                {editingEventId && (
                  <button
                    onClick={onCancelEdit}
                    className="px-3 py-2 rounded-lg text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                  >
                    {t("취소")}
                  </button>
                )}
                <button
                  onClick={onSaveEvent}
                  disabled={!newEventTitle.trim()}
                  className="bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 px-4 py-2 rounded-lg text-sm font-bold hover:opacity-90 disabled:opacity-50 transition-opacity"
                >
                  {editingEventId ? t("수정하기") : t("추가하기")}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}

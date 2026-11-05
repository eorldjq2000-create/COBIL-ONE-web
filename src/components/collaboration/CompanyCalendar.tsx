"use client"

import { useState } from 'react'
import { Globe, Plus } from 'lucide-react'
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter'
import { useLanguage } from '@/contexts/LanguageContext'
import type { CompanyEvent } from '@/hooks/useCompanyEvents'
import { useCompanyEvents } from '@/hooks/useCompanyEvents'
import { useCompanyMeetings } from '@/hooks/useCompanyMeetings'
import { CalendarEventModal } from './company-calendar/CalendarEventModal'
import { CalendarGrid } from './company-calendar/CalendarGrid'
import { CalendarEventForm } from './company-calendar/types'

const emptyEventForm: CalendarEventForm = {
  title: '',
  description: '',
  startDate: '',
  endDate: '',
  color: 'purple',
  isMeetingRoom: false,
}

export default function CompanyCalendar() {
  const router = useLocalizedRouter()
  const { t } = useLanguage()
  const { events } = useCompanyEvents()
  const { saveCompanyEvent, deleteCompanyEvent } = useCompanyMeetings()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingEventId, setEditingEventId] = useState<string | null>(null)
  const [form, setForm] = useState<CalendarEventForm>(emptyEventForm)

  const resetForm = (date: string) => {
    setEditingEventId(null)
    setForm({ ...emptyEventForm, startDate: date, endDate: date })
  }
  const openCreateModal = () => {
    const today = new Date().toISOString().slice(0, 10)
    setSelectedDate(today)
    resetForm(today)
    setIsModalOpen(true)
  }
  const handleDayClick = (day: number) => {
    const date = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    setSelectedDate(date)
    resetForm(date)
    setIsModalOpen(true)
  }
  const handleEdit = (event: CompanyEvent) => {
    setEditingEventId(event.id)
    setForm({
      title: event.title,
      description: event.description || '',
      startDate: event.date,
      endDate: event.end_date || event.date,
      color: event.color,
      isMeetingRoom: Boolean(event.is_meeting),
    })
  }
  const setFormValue = <Key extends keyof CalendarEventForm>(key: Key, value: CalendarEventForm[Key]) => {
    setForm(previous => ({ ...previous, [key]: value }))
  }
  const handleSave = async () => {
    const isSaved = await saveCompanyEvent({
      editingEventId,
      title: form.title,
      description: form.description,
      startDate: form.startDate,
      endDate: form.endDate,
      color: form.color,
      isMeetingRoom: form.isMeetingRoom,
    })
    if (!isSaved) return
    resetForm(selectedDate || '')
    setIsModalOpen(false)
  }

  return <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm space-y-6">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4"><div className="flex items-center gap-3"><div className="p-3 bg-purple-50 dark:bg-purple-900/30 text-purple-600 rounded-xl"><Globe className="w-6 h-6" /></div><div><h2 className="text-xl font-extrabold text-neutral-900 dark:text-white flex items-center gap-2">{t('sub.collaboration.calendar') || '회사 달력'}<span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300 font-bold">{t('전사 공개 일정')}</span></h2><p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('모든 지점 및 전사 임직원에게 공유되는 공식 전사 행사 및 일정 관리')}</p></div></div><button onClick={openCreateModal} className="px-4 py-2.5 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl shadow-md shadow-purple-500/20 flex items-center gap-1.5 transition shrink-0 self-start sm:self-auto"><Plus className="w-4 h-4" />{t('전사 일정 등록')}</button></div>
    <CalendarGrid currentDate={currentDate} events={events} onDayClick={handleDayClick} onNextMonth={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))} onOpenMeeting={meetingId => router.push(`/meetings/${meetingId}`)} onPreviousMonth={() => setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))} onToday={() => setCurrentDate(new Date())} />
    <CalendarEventModal editingEventId={editingEventId} events={events} form={form} isOpen={isModalOpen} onBeginCreate={() => resetForm(selectedDate || '')} onClose={() => setIsModalOpen(false)} onDelete={deleteCompanyEvent} onEdit={handleEdit} onFormChange={setFormValue} onOpenMeeting={meetingId => router.push(`/meetings/${meetingId}`)} onSave={handleSave} selectedDate={selectedDate} t={t} />
  </section>
}

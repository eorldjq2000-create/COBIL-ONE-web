import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, Video } from 'lucide-react'
import type { CompanyEvent } from '@/hooks/useCompanyEvents'

interface CalendarGridProps {
  currentDate: Date
  events: CompanyEvent[]
  onDayClick: (day: number) => void
  onNextMonth: () => void
  onPreviousMonth: () => void
  onToday: () => void
  onOpenMeeting: (meetingId: string) => void
}

const dayNames = ['일', '월', '화', '수', '목', '금', '토']

function getEventColorClass(color: string) {
  return color === 'red' ? 'bg-red-500' : color === 'green' ? 'bg-emerald-500' : color === 'orange' ? 'bg-orange-500' : color === 'purple' ? 'bg-purple-600' : 'bg-blue-500'
}

export function CalendarGrid({ currentDate, events, onDayClick, onNextMonth, onOpenMeeting, onPreviousMonth, onToday }: CalendarGridProps) {
  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const firstDay = new Date(year, month, 1).getDay()
  const calendarDays: Array<number | null> = [...Array(firstDay).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)]
  const weeks: Array<Array<number | null>> = []
  for (let index = 0; index < calendarDays.length; index += 7) {
    weeks.push([...calendarDays.slice(index, index + 7), ...Array(Math.max(0, 7 - calendarDays.slice(index, index + 7).length)).fill(null)])
  }

  return <><div className="flex items-center justify-between mb-4"><h3 className="text-lg font-bold flex items-center gap-2 text-neutral-900 dark:text-neutral-100"><CalendarIcon className="w-5 h-5 text-purple-500" />{year}년 {month + 1}월</h3><div className="flex items-center gap-2"><button onClick={onPreviousMonth} aria-label="이전 달" className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 transition"><ChevronLeft className="w-4 h-4 text-neutral-600 dark:text-neutral-300" /></button><button onClick={onToday} className="px-3 py-1.5 text-xs font-bold rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">오늘</button><button onClick={onNextMonth} aria-label="다음 달" className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 transition"><ChevronRight className="w-4 h-4 text-neutral-600 dark:text-neutral-300" /></button></div></div><div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden"><div className="grid grid-cols-7 bg-neutral-50 dark:bg-neutral-800/50 border-b border-neutral-200 dark:border-neutral-800 text-center font-bold text-xs py-2.5 text-neutral-600 dark:text-neutral-400">{dayNames.map((name, index) => <div key={name} className={index === 0 ? 'text-red-500' : index === 6 ? 'text-blue-500' : ''}>{name}</div>)}</div><div className="divide-y divide-neutral-200 dark:divide-neutral-800">{weeks.map((week, weekIndex) => <div key={weekIndex} className="grid grid-cols-7 divide-x divide-neutral-200 dark:border-neutral-800 min-h-[90px]">{week.map((day, dayIndex) => {
    if (!day) return <div key={dayIndex} className="bg-neutral-50/50 dark:bg-neutral-900/30 p-2" />
    const date = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    const isToday = new Date().toISOString().slice(0, 10) === date
    const dayEvents = events.filter(event => date >= event.date && date <= (event.end_date || event.date))
    return <div key={dayIndex} onClick={() => onDayClick(day)} className={`p-2 transition cursor-pointer hover:bg-purple-50/50 dark:hover:bg-purple-950/20 flex flex-col justify-between ${isToday ? 'bg-purple-50/40 dark:bg-purple-950/20' : ''}`}><div><span className={`text-xs font-bold ${isToday ? 'bg-purple-600 text-white px-1.5 py-0.5 rounded-full' : 'text-neutral-700 dark:text-neutral-300'}`}>{day}</span></div><div className="mt-1 space-y-1 overflow-y-auto max-h-[60px] no-scrollbar">{dayEvents.map(event => <div key={event.id} onClick={clickEvent => { if (event.is_meeting && event.meeting_id) { clickEvent.stopPropagation(); onOpenMeeting(event.meeting_id) } }} className={`text-[10px] font-bold px-1.5 py-0.5 rounded text-white truncate shadow-2xs flex items-center gap-1 ${getEventColorClass(event.color)} ${event.is_meeting ? 'cursor-pointer hover:opacity-90 ring-1 ring-white/50' : ''}`} title={event.is_meeting ? '클릭 시 화상회의실로 이동' : event.title}>{event.is_meeting && <Video className="w-3 h-3 shrink-0" />}<span className="truncate">{event.title}</span></div>)}</div></div>
  })}</div>)}</div></div></>
}

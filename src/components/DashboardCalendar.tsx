"use client"

import { useState, useEffect } from "react"
import { collection, query, onSnapshot, where, doc } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, Plus, Trash2, X, Pencil, Lock, CreditCard } from "lucide-react"
import { toast } from "sonner"
import Link from "next/link"
import { getPlanLimits } from "@/lib/planLimits"
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";
import { getDemoEvents } from "@/lib/demoData";

interface AppEvent {
  id: string
  title: string
  description: string
  date: string // YYYY-MM-DD
  end_date?: string // YYYY-MM-DD
  color: string
  created_by: string
  uid?: string
  branch_id?: string
}

const COLORS = [
  { id: "blue", class: "bg-blue-500", label: "파랑 (일반)" },
  { id: "red", class: "bg-red-500", label: "빨강 (중요/출고)" },
  { id: "green", class: "bg-emerald-500", label: "초록 (입고/완료)" },
  { id: "orange", class: "bg-orange-500", label: "주황 (주의/대기)" },
  { id: "purple", class: "bg-purple-500", label: "보라 (기타)" },
]

export default function DashboardCalendar() {
    const { t } = useLanguage();
  const { appUser } = useAuth()
  const { isDemoMode } = useFeatureFlags()
  const [currentDate, setCurrentDate] = useState(new Date())
  const [events, setEvents] = useState<AppEvent[]>([])
  const [activeTab, setActiveTab] = useState<'my' | 'branch'>('my')
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  
  const planLimits = getPlanLimits(appUser);
  const canUseIntegrated = planLimits.planName !== '프리(무료)';
  
  // Modal state
  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [newEventTitle, setNewEventTitle] = useState("")
  const [newEventDesc, setNewEventDesc] = useState("")
  const [newEventStartDate, setNewEventStartDate] = useState("")
  const [newEventEndDate, setNewEventEndDate] = useState("")
  const [newEventColor, setNewEventColor] = useState("blue")
  const [editingEventId, setEditingEventId] = useState<string | null>(null)

  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const company_code = appUser.company_code

    const q = query(
      collection(db, "Companies", company_code, "Events")
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const loadedEvents = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as AppEvent[]
      setEvents(loadedEvents)
    })

    return () => unsubscribe()
  }, [appUser?.company_code, currentDate])

  const getDaysInMonth = (year: number, month: number) => {
    return new Date(year, month + 1, 0).getDate()
  }

  const getFirstDayOfMonth = (year: number, month: number) => {
    return new Date(year, month, 1).getDay()
  }

  const prevMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1))
  }

  const nextMonth = () => {
    setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1))
  }

  const handleDayClick = (day: number) => {
    const dateStr = `${currentDate.getFullYear()}-${String(currentDate.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    setSelectedDate(dateStr)
    setNewEventStartDate(dateStr)
    setNewEventEndDate(dateStr)
    setEditingEventId(null)
    setNewEventTitle("")
    setNewEventDesc("")
    setNewEventColor("blue")
    setIsModalOpen(true)
  }

  const handleEditClick = (ev: AppEvent) => {
    setEditingEventId(ev.id)
    setNewEventTitle(ev.title)
    setNewEventDesc(ev.description || "")
    setNewEventStartDate(ev.date)
    setNewEventEndDate(ev.end_date || ev.date)
    setNewEventColor(ev.color)
  }

  const handleCancelEdit = () => {
    setEditingEventId(null)
    setNewEventTitle("")
    setNewEventDesc("")
    setNewEventStartDate(selectedDate || "")
    setNewEventEndDate(selectedDate || "")
    setNewEventColor("blue")
  }

  const handleSaveEvent = async () => {
    const company_code = appUser?.company_code
    if (!newEventTitle.trim()) {
      toast.error("일정 제목을 입력해 주세요.")
      return
    }
    if (!newEventStartDate) {
      toast.error("시작 일자를 선택해 주세요.")
      return
    }
    if (!company_code) {
      toast.error("회사 정보가 확인되지 않습니다. 다시 로그인해 주세요.")
      return
    }

    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/collaboration/calendar", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({
          action: editingEventId ? "update" : "create",
          eventId: editingEventId,
          eventData: {
            title: newEventTitle.trim(),
            description: newEventDesc.trim(),
            date: newEventStartDate,
            end_date: newEventEndDate || newEventStartDate,
            color: newEventColor,
            branch_id: (appUser as any)?.branch_id || appUser?.branch || "HQ",
          }
        })
      });
      if (!res.ok) throw new Error("API failed");
      toast.success(editingEventId ? "일정이 수정되었습니다." : "일정이 추가되었습니다.")
      if (editingEventId) setEditingEventId(null)
      setNewEventTitle("")
      setNewEventDesc("")
      setNewEventStartDate(selectedDate || "")
      setNewEventEndDate(selectedDate || "")
      setNewEventColor("blue")
      setIsModalOpen(false)
    } catch (error: any) {
      console.error("일정 저장 오류:", error)
      toast.error(error?.message || (editingEventId ? "일정 수정 실패" : "일정 추가 실패"))
    }
  }

  const handleDeleteEvent = async (eventId: string) => {
    if (!confirm("이 일정을 삭제하시겠습니까?")) return
    const company_code = appUser?.company_code
    if (!company_code) return
    try {
      const res = await fetch(`/api/dashboard/events?eventId=${eventId}`, {
        method: "DELETE"
      });
      if (!res.ok) throw new Error("Failed to delete event");
      toast.success("일정이 삭제되었습니다.")
    } catch (error) {
      console.error(error)
      toast.error("삭제 실패")
    }
  }

  // Generate Calendar Grid
  const year = currentDate.getFullYear()
  const month = currentDate.getMonth()
  const daysInMonth = getDaysInMonth(year, month)
  const firstDay = getFirstDayOfMonth(year, month)
  
  const days = []
  for (let i = 0; i < firstDay; i++) {
    days.push(null) // Empty cells before the 1st
  }
  for (let i = 1; i <= daysInMonth; i++) {
    days.push(i)
  }

  const weeks = []
  let currentWeek = []
  days.forEach((day, index) => {
    currentWeek.push(day)
    if (currentWeek.length === 7 || index === days.length - 1) {
      while (currentWeek.length < 7) {
        currentWeek.push(null) // Pad end of month
      }
      weeks.push(currentWeek)
      currentWeek = []
    }
  })

  const dayNames = ["일", "월", "화", "수", "목", "금", "토"];

  const demoEvents = (isDemoMode ? getDemoEvents(appUser?.user_name || "데모 사용자") : []) as AppEvent[];
  const allEffectiveEvents = isDemoMode ? [...demoEvents, ...events] : events;

  // Filter events based on active tab
  const filteredEvents = allEffectiveEvents.filter(e => {
    if (activeTab === 'branch') {
      const userBranch = (appUser as any)?.branch_id || appUser?.branch || "HQ";
      return e.branch_id === "공통" || e.branch_id === "common" || e.branch_id === userBranch;
    }
    return e.uid === appUser?.uid || e.created_by === appUser?.user_name;
  })

  // Events for selected date (shows all events that span across this day)
  const selectedDateEvents = filteredEvents.filter(e => {
    const end = e.end_date || e.date
    return selectedDate && selectedDate >= e.date && selectedDate <= end
  })

  return (
    <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm overflow-y-auto" style={{ maxHeight: 'calc(100vh - 220px)' }}>
      
      {/* Tabs */}
      <div className="flex border-b border-neutral-200 dark:border-neutral-800 mb-6 gap-6">
        <button 
          onClick={() => setActiveTab('my')}
          className={`pb-3 text-sm font-bold border-b-2 transition-colors ${activeTab === 'my' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
        >
          {t('개인 달력')}</button>
        <button 
          onClick={() => {
            if (canUseIntegrated) {
              setActiveTab('branch')
            } else {
              setShowUpgradeModal(true)
            }
          }}
          className={`pb-3 text-sm font-bold border-b-2 transition-colors flex items-center gap-1 ${activeTab === 'branch' ? 'border-blue-500 text-blue-600 dark:text-blue-400' : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'}`}
        >
          {t('지점 달력')}{!canUseIntegrated && <span className="ml-1 w-4 h-4 flex items-center justify-center bg-amber-100 text-amber-600 rounded-full text-[10px]">🔒</span>}
        </button>
      </div>

      {/* Calendar Header */}
      <div className="flex items-center justify-between mb-6">
        <h2 className="text-xl font-bold flex items-center gap-2 text-neutral-900 dark:text-neutral-100">
          <CalendarIcon className="w-6 h-6 text-blue-500" />
          {activeTab === 'my' ? '내 캘린더' : '지점 캘린더'}
        </h2>
        <div className="flex items-center gap-4">
          <button onClick={prevMonth} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors">
            <ChevronLeft className="w-5 h-5" />
          </button>
          <span className="text-lg font-bold min-w-[100px] text-center">
            {year}{t('년')}{month + 1}{t('월')}</span>
          <button onClick={nextMonth} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors">
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Calendar Grid */}
      <div className="w-full border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        {/* Days Header */}
        <div className="grid grid-cols-7 bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800">
          {dayNames.map((name, i) => (
            <div key={name} className={`py-3 text-center text-sm font-bold ${i === 0 ? 'text-red-500' : i === 6 ? 'text-blue-500' : 'text-neutral-500 dark:text-neutral-400'}`}>
              {name}
            </div>
          ))}
        </div>
        
        {/* Weeks */}
        <div className="divide-y divide-neutral-200 dark:divide-neutral-800 bg-white dark:bg-neutral-900">
          {weeks.map((week, wIdx) => (
            <div key={wIdx} className="grid grid-cols-7 divide-x divide-neutral-200 dark:divide-neutral-800">
              {week.map((day, dIdx) => {
                if (day === null) {
                  return <div key={`empty-${wIdx}-${dIdx}`} className="min-h-[100px] bg-neutral-50/50 dark:bg-neutral-950/50"></div>
                }
                
                const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                const dayEvents = events.filter(e => {
                  const end = e.end_date || e.date
                  return dateStr >= e.date && dateStr <= end
                }).sort((a, b) => {
                  if (a.date === b.date) {
                    const aEnd = a.end_date || a.date;
                    const bEnd = b.end_date || b.date;
                    return aEnd > bEnd ? -1 : 1;
                  }
                  return a.date > b.date ? 1 : -1;
                })
                const isToday = new Date().toDateString() === new Date(year, month, day).toDateString()
                
                return (
                  <div 
                    key={day} 
                    onClick={() => handleDayClick(day)}
                    className="min-h-[100px] p-2 hover:bg-blue-50/50 dark:hover:bg-blue-900/10 cursor-pointer transition-colors relative group"
                  >
                    <div className={`text-sm font-medium w-7 h-7 flex items-center justify-center rounded-full mb-1 ${
                      isToday ? 'bg-blue-600 text-white shadow-md' : 
                      dIdx === 0 ? 'text-red-500' : 
                      dIdx === 6 ? 'text-blue-500' : 
                      'text-neutral-700 dark:text-neutral-300'
                    }`}>
                      {day}
                    </div>
                    
                    <div className="space-y-1">
                      {dayEvents.slice(0, 3).map(ev => {
                        const colorObj = COLORS.find(c => c.id === ev.color) || COLORS[0]
                        const endStr = ev.end_date || ev.date
                        const isStart = dateStr === ev.date || dIdx === 0
                        const isEnd = dateStr === endStr || dIdx === 6
                        
                        const leftClass = isStart ? "rounded-l" : "rounded-l-none -ml-2 pl-2"
                        const rightClass = isEnd ? "rounded-r" : "rounded-r-none -mr-2 pr-2"
                        
                        return (
                          <div key={ev.id} className={`text-[10px] py-0.5 text-white truncate z-10 relative ${colorObj.class} ${leftClass} ${rightClass} px-1.5`}>
                            {isStart ? ev.title : "\u00A0"}
                          </div>
                        )
                      })}
                      {dayEvents.length > 3 && (
                        <div className="text-[10px] text-neutral-500 font-medium pl-1">
                          +{dayEvents.length - 3}{t('개 더보기')}</div>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Day Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl shadow-xl flex flex-col max-h-[90vh]">
            <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
              <h3 className="text-lg font-bold flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-blue-500" />
                {selectedDate} {t('일정')}</h3>
              <button onClick={() => setIsModalOpen(false)} className="p-2 text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="p-4 flex-1 overflow-y-auto space-y-4 bg-neutral-50 dark:bg-neutral-950">
              {/* Existing Events */}
              {selectedDateEvents.length === 0 ? (
                <div className="text-center py-8 text-neutral-400 text-sm">{t('등록된 일정이 없습니다.')}</div>
              ) : (
                <div className="space-y-2">
                  {selectedDateEvents.map(ev => {
                    const colorObj = COLORS.find(c => c.id === ev.color) || COLORS[0]
                    return (
                      <div key={ev.id} className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-3 rounded-xl shadow-sm flex items-start gap-3">
                        <div className={`w-3 h-3 rounded-full mt-1.5 shrink-0 ${colorObj.class}`}></div>
                        <div className="flex-1">
                          <h4 className="font-bold text-sm text-neutral-900 dark:text-neutral-100">{ev.title}</h4>
                          <p className="text-[10px] font-medium text-neutral-400 mt-0.5">
                            {ev.date} {ev.end_date && ev.end_date !== ev.date && `~ ${ev.end_date}`}
                          </p>
                          {ev.description && <p className="text-xs text-neutral-500 mt-1">{ev.description}</p>}
                          <p className="text-[10px] text-neutral-400 mt-2">{t('작성자:')}{ev.created_by}</p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button 
                            onClick={() => handleEditClick(ev)}
                            className="p-1.5 text-neutral-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20 rounded-md transition-colors"
                            title={t('수정')}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button 
                            onClick={() => handleDeleteEvent(ev.id)}
                            className="p-1.5 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-md transition-colors"
                            title={t('삭제')}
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
                {editingEventId ? "일정 수정" : "새 일정 추가"}
              </h4>
              <div className="space-y-3">
                <input 
                  type="text" 
                  placeholder={t('일정 제목')} 
                  value={newEventTitle}
                  onChange={e => setNewEventTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent focus:ring-2 focus:ring-blue-500 outline-none"
                />
                <input 
                  type="text" 
                  placeholder={t('상세 내용 (선택)')} 
                  value={newEventDesc}
                  onChange={e => setNewEventDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent focus:ring-2 focus:ring-blue-500 outline-none"
                />
                <div className="flex items-center gap-4">
                  <div className="flex-1 flex items-center gap-2">
                    <span className="text-sm font-medium text-neutral-600 dark:text-neutral-400 shrink-0">{t('시작일:')}</span>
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
                    <span className="text-sm font-medium text-neutral-600 dark:text-neutral-400 shrink-0">{t('종료일:')}</span>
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
                  {COLORS.map(c => (
                    <button
                      key={c.id}
                      onClick={() => setNewEventColor(c.id)}
                      className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform ${c.class} ${newEventColor === c.id ? 'ring-2 ring-offset-2 ring-neutral-400 dark:ring-offset-neutral-900 scale-110' : ''}`}
                      title={c.label}
                    />
                  ))}
                  <div className="ml-auto flex items-center gap-2">
                    {editingEventId && (
                      <button 
                        onClick={handleCancelEdit}
                        className="px-3 py-2 rounded-lg text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                      >
                        {t('취소')}</button>
                    )}
                    <button 
                      onClick={handleSaveEvent}
                      disabled={!newEventTitle.trim()}
                      className="bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 px-4 py-2 rounded-lg text-sm font-bold hover:opacity-90 disabled:opacity-50 transition-opacity"
                    >
                      {editingEventId ? "수정하기" : "추가하기"}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upgrade Modal */}
      {showUpgradeModal && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200 border border-neutral-200 dark:border-neutral-800 relative">
            
            <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-8 text-center relative overflow-hidden">
              <div className="absolute inset-0 opacity-20 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] mix-blend-overlay"></div>
              <Lock className="w-12 h-12 text-blue-200 mx-auto mb-4" />
              <h3 className="text-xl font-extrabold text-white mb-2 relative z-10">
                {t('지점 캘린더 기능')}</h3>
              <p className="text-blue-100 text-sm relative z-10">{t('이 기능은 상위 요금제 전용 프리미엄 기능입니다.')}</p>
            </div>
            
            <div className="p-6 text-center">
              <p className="text-neutral-600 dark:text-neutral-400 mb-6 leading-relaxed text-sm">
                {t('코빌원(COBIL-ONE)을 업그레이드하고')}<br/>
                {t('제한 없이 모든 강력한 기능들을 마음껏 사용해 보세요!')}</p>
              
              <div className="flex flex-col gap-3">
                <Link 
                  href="/billing"
                  onClick={() => setShowUpgradeModal(false)}
                  className="w-full py-3 px-4 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition-colors shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2"
                >
                  <CreditCard className="w-5 h-5" />
                  {t('요금제 업그레이드 하기')}</Link>
                <button 
                  onClick={() => setShowUpgradeModal(false)} 
                  className="w-full py-3 px-4 text-neutral-500 font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
                >
                  {t('나중에 하기')}</button>
              </div>
            </div>
            
          </div>
        </div>
      )}
    </section>
  )
}

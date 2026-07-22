"use client"

import { useState, useEffect } from "react"
import { db } from "@/lib/firebase"
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, deleteDoc, doc, where, getDocs } from "firebase/firestore"
import { useAuth } from "@/contexts/AuthContext"
import { useRouter } from "next/navigation"
import { Users, Plus, MessageSquare, ChevronRight, Loader2, Calendar, Trash2, Search, Sparkles } from "lucide-react"
import { toast } from "sonner"
import Link from "next/link"

interface Meeting {
  id: string
  title: string
  status: "ongoing" | "completed"
  created_at: any
  summary?: string
  participants?: string[]
  created_by?: string
  created_by_name?: string
}

import { getPlanLimits } from "@/lib/planLimits"
import { useLanguage } from "@/contexts/LanguageContext";

export default function MeetingsPage() {
    const { t } = useLanguage();
  const { appUser, loading: isAuthLoading } = useAuth()
  const router = useRouter()
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isCreating, setIsCreating] = useState(false)
  const [newTitle, setNewTitle] = useState("")
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [searchDate, setSearchDate] = useState("") // YYYY-MM-DD
  const [searchQuery, setSearchQuery] = useState("")
  const [usageCount, setUsageCount] = useState(0)
  const [usageMonth, setUsageMonth] = useState("")
  const [companyUsers, setCompanyUsers] = useState<any[]>([])
  const [selectedParticipants, setSelectedParticipants] = useState<string[]>([])

  const planLimits = getPlanLimits(appUser)

  // Basic feature: no premium lock needed
  useEffect(() => {
    if (!appUser?.company_code) return
    
    let startDate = new Date()
    let endDate = new Date()

    if (searchDate) {
      startDate = new Date(searchDate)
      startDate.setHours(0, 0, 0, 0)
      endDate = new Date(searchDate)
      endDate.setHours(23, 59, 59, 999)
    } else {
      // Default: Last 7 days
      startDate = new Date()
      startDate.setDate(startDate.getDate() - 7)
      startDate.setHours(0, 0, 0, 0)
    }
    
    const q = query(
      collection(db, "Companies", appUser.company_code, "Meetings"),
      where("created_at", ">=", startDate),
      where("created_at", "<=", endDate),
      orderBy("created_at", "desc")
    )
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Meeting[]
      
      const isMaster = appUser.role === 'master' || appUser.role === 'admin'
      const filteredByAuth = data.filter(m => {
        const isPublic = !m.participants || m.participants.length === 0
        const isCreator = m.created_by === appUser.uid
        const isParticipant = m.participants?.includes(appUser.uid)
        return isPublic || isCreator || isParticipant || isMaster
      })
      
      setMeetings(filteredByAuth)
      setIsLoading(false)
    }, (error) => {
      console.error("Firestore Error in Meetings:", error)
      if (error.message.includes("Missing or insufficient permissions")) {
        toast.error("데이터베이스 접근 권한이 없습니다. 관리자가 규칙을 업데이트해야 합니다.")
      } else {
        toast.error("회의 목록을 불러오지 못했습니다: " + error.message)
      }
      setIsLoading(false)
    })
    
    // Fetch users for designated meetings
    const fetchUsers = async () => {
      try {
        const snap = await getDocs(collection(db, "Companies", appUser.company_code, "Employees"))
        setCompanyUsers(snap.docs.map(doc => ({ id: doc.id, ...doc.data() })))
      } catch (e) {
        // Fallback to global Users
        try {
          const snap2 = await getDocs(query(collection(db, "Users"), where("company_code", "==", appUser.company_code)))
          setCompanyUsers(snap2.docs.map(doc => ({ id: doc.id, ...doc.data() })))
        } catch (err) {
          console.error("Fetch users error", err)
        }
      }
    }
    fetchUsers()
    
    return () => unsubscribe()
  }, [appUser?.company_code, searchDate])

  // Get AI Usage Count
  useEffect(() => {
    if (!appUser?.company_code) return;
    const unsub = onSnapshot(doc(db, "Companies", appUser.company_code), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setUsageCount(data.ai_summary_usage_count || 0);
        setUsageMonth(data.ai_summary_usage_month || "");
      }
    });
    return () => unsub();
  }, [appUser?.company_code]);

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim() || !appUser?.company_code) return
    
    setIsCreating(true)
    try {
      const docRef = await addDoc(collection(db, "Companies", appUser.company_code, "Meetings"), {
        title: newTitle.trim(),
        status: "ongoing",
        created_at: serverTimestamp(),
        created_by: appUser.uid,
        created_by_name: appUser.user_name,
        participants: selectedParticipants
      })
      toast.success("회의방이 생성되었습니다.")
      setIsModalOpen(false)
      setNewTitle("")
      setSelectedParticipants([])
      router.push(`/meetings/${docRef.id}`)
    } catch (error) {
      console.error(error)
      toast.error("회의 생성에 실패했습니다.")
    } finally {
      setIsCreating(false)
    }
  }

  const handleDeleteMeeting = async (e: React.MouseEvent, meetingId: string) => {
    e.preventDefault() // prevent navigating
    if (!appUser?.company_code) return
    if (!window.confirm("이 회의 기록을 정말 삭제하시겠습니까? 삭제 후에는 복구할 수 없습니다.")) return

    try {
      await deleteDoc(doc(db, "Companies", appUser.company_code, "Meetings", meetingId))
      toast.success("회의 기록이 삭제되었습니다.")
    } catch (error: any) {
      console.error("Delete meeting error:", error)
      toast.error(error.message?.includes("permission") 
        ? "자신이 생성한 회의만 삭제할 수 있습니다." 
        : "삭제 중 오류가 발생했습니다.")
    }
  }

  const formatDate = (timestamp: any) => {
    if (!timestamp?.toDate) return ""
    const date = timestamp.toDate()
    return new Intl.DateTimeFormat('ko-KR', {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    }).format(date)
  }

  const filteredMeetings = meetings.filter(m => 
    m.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
    (m.summary && m.summary.toLowerCase().includes(searchQuery.toLowerCase()))
  )

  return (
    <div className="w-full p-4 md:p-8 max-w-5xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <Users className="w-6 h-6 text-blue-500" />
            {t('온라인 회의')}</h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">
            {t('실시간 채팅 회의를 진행하고 AI가 자동으로 요약한 결과를 확인하세요.')}</p>
          {planLimits.maxAiSummariesPerMonth > 0 && (
            <div className="flex items-center gap-2 mt-3 text-sm bg-purple-50 dark:bg-purple-900/30 text-purple-700 dark:text-purple-300 px-3 py-1.5 rounded-full w-fit border border-purple-100 dark:border-purple-800">
              <Sparkles className="w-4 h-4" />
              <span className="font-medium">
                {planLimits.maxAiSummariesPerMonth === Infinity ? (
                  'AI 요약 잔여 횟수: 무제한'
                ) : (
                  `AI 요약 잔여 횟수: ${Math.max(0, planLimits.maxAiSummariesPerMonth - (usageMonth === new Date().toISOString().slice(0, 7) ? usageCount : 0))}회 / ${planLimits.maxAiSummariesPerMonth}회 (매월 갱신)`
                )}
              </span>
            </div>
          )}
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 font-medium transition-colors shrink-0"
        >
          <Plus className="w-5 h-5" />
          {t('새 회의 시작')}</button>
      </div>

      {/* 검색 바 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 mb-6 flex flex-col sm:flex-row gap-4 items-center">
        <div className="flex-1 w-full relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400" />
          <input 
            type="text" 
            placeholder={t('회의 제목이나 요약 내용 검색...')} 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border-transparent focus:bg-white dark:focus:bg-neutral-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:text-white transition-all outline-none"
          />
        </div>
        <div className="w-full sm:w-auto shrink-0 flex items-center gap-2">
          <Calendar className="w-5 h-5 text-neutral-400" />
          <input 
            type="date" 
            value={searchDate}
            onChange={(e) => setSearchDate(e.target.value)}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border-transparent focus:bg-white dark:focus:bg-neutral-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500 dark:text-white transition-all outline-none"
            title={t('특정 날짜 검색 (비워두면 최근 1주일)')}
          />
          {searchDate && (
            <button 
              onClick={() => setSearchDate("")}
              className="px-3 py-2 text-sm text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
            >
              {t('초기화')}</button>
          )}
        </div>
      </div>

      <div className="min-h-[400px]">
        {isLoading ? (
        <div className="flex justify-center items-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        </div>
      ) : filteredMeetings.length === 0 ? (
        <div className="flex flex-col items-center justify-center h-[160px] bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">
          <MessageSquare className="w-8 h-8 text-neutral-300 dark:text-neutral-700 mb-3" />
          <h3 className="text-base font-bold text-neutral-900 dark:text-white mb-1">{t('검색된 회의가 없습니다')}</h3>
          <p className="text-sm text-neutral-500">{t('다른 날짜나 검색어를 입력해보세요.')}</p>
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredMeetings.map((meeting) => (
            <Link 
              key={meeting.id} 
              href={`/meetings/${meeting.id}`}
              className="block bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 hover:border-blue-500 dark:hover:border-blue-500 transition-colors group relative overflow-hidden"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-3 mb-2">
                    <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                      meeting.status === 'ongoing' 
                        ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
                        : 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                    }`}>
                      {meeting.status === 'ongoing' ? '진행중' : '종료됨'}
                    </span>
                    <span className="flex items-center gap-1 text-sm text-neutral-500">
                      <Calendar className="w-4 h-4" />
                      {formatDate(meeting.created_at)}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-neutral-900 dark:text-white truncate">
                    {meeting.title}
                  </h3>
                  {meeting.status === 'completed' && meeting.summary && (
                    <p className="mt-3 text-neutral-600 dark:text-neutral-400 text-sm line-clamp-2">
                      {meeting.summary}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0 pt-2">
                  <button 
                    onClick={(e) => handleDeleteMeeting(e, meeting.id)}
                    className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-full transition-colors"
                    title={t('삭제')}
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                  <div className="text-neutral-400 group-hover:text-blue-500 transition-colors">
                    <ChevronRight className="w-6 h-6" />
                  </div>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
      </div>

      {/* 새 회의 생성 모달 */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 w-full max-w-md border border-neutral-200 dark:border-neutral-800 shadow-xl">
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-4">{t('새 회의 시작')}</h2>
            <form onSubmit={handleCreateMeeting}>
              <div className="mb-6">
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                  {t('회의 주제 (제목)')}</label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder={t('예: 주간 업무 보고, 발주처 미팅 등')}
                  className="w-full px-4 py-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 border-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                />
              </div>
              <div className="mb-6">
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                  {t('지정 참석자 (선택 안함 시 전체 공개)')}</label>
                <div className="max-h-40 overflow-y-auto rounded-xl border border-neutral-200 dark:border-neutral-800 p-2 space-y-1">
                  {companyUsers.filter(u => u.id !== appUser.uid).map(user => {
                    const isSelected = selectedParticipants.includes(user.id);
                    return (
                      <label key={user.id} className="flex items-center gap-3 p-2 hover:bg-neutral-50 dark:hover:bg-neutral-800 rounded-lg cursor-pointer transition-colors">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setSelectedParticipants(prev => [...prev, user.id]);
                            } else {
                              setSelectedParticipants(prev => prev.filter(id => id !== user.id));
                            }
                          }}
                          className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                        />
                        <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                          {user.user_name || user.name} {user.position && `(${user.position})`}
                        </span>
                      </label>
                    );
                  })}
                  {companyUsers.filter(u => u.id !== appUser.uid).length === 0 && (
                    <p className="text-sm text-neutral-500 p-2 text-center">{t('선택 가능한 직원이 없습니다.')}</p>
                  )}
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 text-neutral-600 dark:text-neutral-400 font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
                >
                  {t('취소')}</button>
                <button
                  type="submit"
                  disabled={isCreating || !newTitle.trim()}
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl disabled:opacity-50 transition-colors flex justify-center items-center"
                >
                  {isCreating ? <Loader2 className="w-5 h-5 animate-spin" /> : "회의방 생성"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

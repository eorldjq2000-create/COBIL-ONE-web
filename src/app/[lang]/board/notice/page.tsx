"use client"

import { useEffect, useState } from "react"
import { collection, query, onSnapshot, addDoc, serverTimestamp, deleteDoc, doc, updateDoc } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { Megaphone, Plus, Trash2, Calendar, User, Search, ChevronLeft, ChevronRight, Pin, ChevronDown, ChevronUp } from "lucide-react"
import { toast } from "sonner"
import { useLanguage } from "@/contexts/LanguageContext";
import { AutoTranslateBadge } from "@/components/common/AutoTranslateBadge";
import { useApiClient } from "@/lib/apiClient";

interface Notice {
  id: string
  title: string
  content: string
  is_global: boolean
  author_name: string
  author_uid: string
  author_rank?: string
  created_at: any
  is_pinned?: boolean
}

export default function NoticeBoard() {
  const { t, lang } = useLanguage();
  const { appUser } = useAuth()
  const apiFetch = useApiClient()
  const [notices, setNotices] = useState<Notice[]>([])
  const [users, setUsers] = useState<Record<string, any>>({})
  const [loading, setLoading] = useState(true)
  
  const [searchTerm, setSearchTerm] = useState("")
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10
  
  const currentMonthStr = new Date().toISOString().slice(0, 7)
  const [selectedMonth, setSelectedMonth] = useState(currentMonthStr)
  
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})
  const toggleExpand = (id: string) => {
    setExpanded(prev => ({ ...prev, [id]: !prev[id] }))
  }

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [title, setTitle] = useState("")
  const [content, setContent] = useState("")
  const [isGlobal, setIsGlobal] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // 부장 이상(RankWeight 70), 또는 master 권한만 전체 공지 가능
  const canPostGlobal = appUser?.role === "master" || (appUser?.permission_level && appUser.permission_level >= 70)

  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const cc = appUser.company_code
    
    const q = query(
      collection(db, "Companies", cc, "Notices")
    )

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Notice))
      // 클라이언트 측 정렬
      data.sort((a, b) => {
        if (a.is_pinned && !b.is_pinned) return -1
        if (!a.is_pinned && b.is_pinned) return 1
        const timeA = a.created_at?.toMillis?.() || 0
        const timeB = b.created_at?.toMillis?.() || 0
        return timeB - timeA
      })
      setNotices(data)
      setLoading(false)
    }, (error) => {
      console.error("Failed to fetch notices:", error)
      toast.error("공지사항을 불러오는 중 오류가 발생했습니다.")
      setLoading(false)
    })

    // Users는 공지 작성자 표시용 → 1회만 fetch (onSnapshot 불필요)
    const fetchUsers = async () => {
      try {
        const res = await apiFetch("/api/companies/branches")
        if (res.ok) {
          const data = await res.json()
          const uMap: Record<string, any> = {}
          ;(data.staff || []).forEach((u: any) => { uMap[u.uid] = u })
          setUsers(uMap)
        }
      } catch (err) {
        console.error("Notice: users fetch error:", err)
      }
    }
    fetchUsers()
    
    return () => {
      unsubscribe()
    }
  }, [appUser?.company_code])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || !content.trim()) return
    const cc = appUser?.company_code
    if (!cc) return

    setIsSubmitting(true)
    try {
      await addDoc(collection(db, "Companies", cc, "Notices"), {
        company_code: cc,
        title: title.trim(),
        content: content.trim(),
        is_global: canPostGlobal ? isGlobal : false,
        author_name: appUser?.user_name,
        author_rank: appUser?.rank || (appUser?.role === "master" ? "대표" : "사원"),
        author_uid: appUser?.uid,
        created_at: serverTimestamp()
      })
      toast.success("공지가 등록되었습니다.")
      setIsModalOpen(false)
      setTitle("")
      setContent("")
      setIsGlobal(false)
    } catch (e) {
      console.error(e)
      toast.error("등록 실패")
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    if (!confirm("정말 삭제하시겠습니까?")) return
    const cc = appUser?.company_code
    if (!cc) return
    try {
      await deleteDoc(doc(db, "Companies", cc, "Notices", id))
      toast.success("삭제되었습니다.")
    } catch (e) {
      console.error(e)
      toast.error("삭제 실패")
    }
  }

  const handleTogglePin = async (id: string, currentPin: boolean, e: React.MouseEvent) => {
    e.stopPropagation()
    const cc = appUser?.company_code
    if (!cc) return
    try {
      await updateDoc(doc(db, "Companies", cc, "Notices", id), {
        is_pinned: !currentPin
      })
      toast.success(!currentPin ? "상단에 고정되었습니다." : "상단 고정이 해제되었습니다.")
    } catch (e) {
      console.error(e)
      toast.error("고정 변경 실패")
    }
  }

  const formatDate = (timestamp: any) => {
    if (!timestamp) return ""
    try {
      let d: Date;
      if (typeof timestamp.toDate === 'function') {
        d = timestamp.toDate()
      } else {
        d = new Date(timestamp)
      }
      if (isNaN(d.getTime())) return ""
      return `${d.getFullYear()}.${String(d.getMonth()+1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
    } catch {
      return ""
    }
  }

  const filteredNotices = notices.filter(notice => {
    if (!notice.is_pinned && selectedMonth) {
      const dateObj = notice.created_at?.toDate ? notice.created_at.toDate() : new Date();
      const derivedMonth = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}`;
      if (derivedMonth !== selectedMonth) return false;
    }

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      return (notice.title || "").toLowerCase().includes(term) || 
             (notice.content || "").toLowerCase().includes(term) ||
             (notice.author_name || "").toLowerCase().includes(term);
    }
    
    return true;
  })

  const totalPages = Math.ceil(filteredNotices.length / itemsPerPage)
  const startIndex = (currentPage - 1) * itemsPerPage
  const paginatedNotices = filteredNotices.slice(startIndex, startIndex + itemsPerPage)

  return (
    <main className="w-full max-w-[95%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:flex-wrap md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-3">
            <Megaphone className="w-8 h-8 text-blue-600 shrink-0" />
            <h1 className="text-3xl font-bold bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent break-keep whitespace-nowrap">
              {t('사내 공지게시판')}
            </h1>
          </div>
          <p className="text-neutral-500 mt-2 font-medium break-keep">{t('조직의 중요한 소식과 업데이트를 확인하세요.')}</p>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-4 w-full md:w-auto shrink-0">
          <input 
            type="month" 
            value={selectedMonth}
            onChange={(e) => {
              setSelectedMonth(e.target.value)
              setCurrentPage(1)
            }}
            className="w-full sm:w-auto px-4 py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm transition-all text-sm font-medium"
          />
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-neutral-400" />
            <input 
              type="text" 
              placeholder={t('제목, 내용, 작성자 검색...')} 
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value)
                setCurrentPage(1)
              }}
              className="w-full pl-10 pr-4 py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm transition-all"
            />
          </div>
          <button 
            onClick={() => setIsModalOpen(true)}
            className="w-full sm:w-auto flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-xl font-bold transition-colors shadow-lg shadow-blue-500/20"
          >
            <Plus className="w-5 h-5" />
            {t('공지 작성')}</button>
        </div>
      </header>

      <div className="w-full">
        {loading ? (
          <div className="p-12 text-center text-neutral-500 font-medium bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">{t('불러오는 중...')}</div>
        ) : filteredNotices.length === 0 ? (
          <div className="p-12 text-center text-neutral-500 font-medium bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800">{t('검색 결과가 없습니다.')}</div>
        ) : (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-6">
              {paginatedNotices.map(notice => (
              <div 
                key={notice.id} 
                onClick={() => toggleExpand(notice.id)}
                className="group relative bg-white dark:bg-neutral-900 p-8 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between overflow-hidden cursor-pointer"
              >
                
                {/* Decoration */}
                <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-bl from-blue-100 to-transparent dark:from-blue-900/20 opacity-50 rounded-bl-full pointer-events-none transition-transform group-hover:scale-110"></div>
                {notice.is_global && (
                  <div className="absolute top-0 left-0 w-full h-1.5 bg-gradient-to-r from-red-500 to-orange-500"></div>
                )}

                <div>
                  <div className={`flex justify-between items-start relative z-10 ${expanded[notice.id] ? 'mb-0' : 'mb-6'}`}>
                    <div className="flex flex-wrap items-center gap-3 pr-4">
                      {notice.is_pinned && (
                        <span className="flex items-center gap-1 px-3 py-1 bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400 text-sm font-bold rounded-full shadow-sm">
                          <Pin className="w-3.5 h-3.5 fill-current" /> {t('상단고정')}</span>
                      )}
                      {notice.is_global && (
                        <span className="px-3 py-1 bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400 text-sm font-bold rounded-full shadow-sm">
                          {t('전체공지')}</span>
                      )}
                      <h3 className="text-xl md:text-2xl font-bold text-neutral-900 dark:text-white leading-tight tracking-tight">{notice.title}</h3>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {appUser?.uid === notice.author_uid || appUser?.role === "master" ? (
                        <>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleTogglePin(notice.id, !!notice.is_pinned, e); }}
                            className={`p-2 rounded-xl transition-colors ${
                              notice.is_pinned 
                                ? "text-blue-600 bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/40" 
                                : "text-neutral-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/20"
                            }`}
                            title={notice.is_pinned ? "고정 해제" : "상단 고정"}
                          >
                            <Pin className={`w-5 h-5 ${notice.is_pinned ? "fill-current" : ""}`} />
                          </button>
                          <button 
                            onClick={(e) => { e.stopPropagation(); handleDelete(notice.id, e); }}
                            className="p-2 text-neutral-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-xl transition-colors"
                            title={t('삭제')}
                          >
                            <Trash2 className="w-5 h-5" />
                          </button>
                        </>
                      ) : null}
                      <button className="p-2 text-neutral-400 group-hover:text-neutral-600 dark:group-hover:text-neutral-300 transition-colors">
                        {expanded[notice.id] ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>
                  
                  {expanded[notice.id] && (
                    <div className="text-lg text-neutral-700 dark:text-neutral-300 leading-relaxed mt-6 mb-8 relative z-10 font-normal border-t border-neutral-100 dark:border-neutral-800 pt-6 space-y-4">
                      <div className="flex items-center justify-between pb-2 border-b border-neutral-100 dark:border-neutral-800">
                        <span className="text-xs font-bold text-neutral-400">{t('공지 본문 자동 번역 (DeepL / Papago i18n)')}</span>
                        <AutoTranslateBadge text={notice.content} sourceLang="ko" targetLang={lang || 'en'} />
                      </div>
                      <div className="whitespace-pre-wrap">
                        {notice.content}
                      </div>
                    </div>
                  )}
                </div>

                <div className={`flex items-center gap-6 mt-auto border-neutral-100 dark:border-neutral-800 text-sm font-bold text-neutral-500 dark:text-neutral-400 relative z-10 ${expanded[notice.id] ? '' : 'pt-6 border-t'}`}>
                  <div className="flex items-center gap-1.5 text-xs text-neutral-500 bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-full shrink-0">
                    <User className="w-4 h-4 text-blue-500" /> 
                    {notice.author_name} <span className="font-medium opacity-80">{notice.author_rank || users[notice.author_uid]?.rank || (users[notice.author_uid]?.role === "master" ? "대표" : "사원")}</span>
                  </div>
                  <span className="flex items-center gap-2 bg-neutral-100 dark:bg-neutral-800 px-3 py-1.5 rounded-lg">
                    <Calendar className="w-4 h-4 text-emerald-500" /> {formatDate(notice.created_at)}
                  </span>
                </div>
              </div>
            ))}
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex justify-center items-center gap-2 pt-6">
                <button 
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                  disabled={currentPage === 1}
                  className="p-2 rounded-xl hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors text-neutral-600 dark:text-neutral-400"
                >
                  <ChevronLeft className="w-6 h-6" />
                </button>
                
                <div className="flex items-center gap-1">
                  {Array.from({ length: totalPages }).map((_, i) => (
                    <button
                      key={i}
                      onClick={() => setCurrentPage(i + 1)}
                      className={`w-10 h-10 rounded-xl font-bold transition-all ${
                        currentPage === i + 1 
                          ? "bg-blue-600 text-white shadow-md shadow-blue-500/20" 
                          : "hover:bg-white dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
                      }`}
                    >
                      {i + 1}
                    </button>
                  ))}
                </div>

                <button 
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                  disabled={currentPage === totalPages}
                  className="p-2 rounded-xl hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors text-neutral-600 dark:text-neutral-400"
                >
                  <ChevronRight className="w-6 h-6" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Write Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-2xl rounded-2xl shadow-2xl p-6">
            <h2 className="text-2xl font-bold mb-6 text-neutral-900 dark:text-white">{t('새 공지사항 작성')}</h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('제목')}</label>
                <input 
                  type="text" 
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('내용')}</label>
                <textarea 
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  rows={6}
                  className="w-full p-3 bg-neutral-50 dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 resize-none"
                  required
                />
              </div>
              
              {canPostGlobal && (
                <label className="flex items-center gap-2 cursor-pointer p-3 border border-red-200 dark:border-red-900/50 bg-red-50 dark:bg-red-900/20 rounded-xl">
                  <input 
                    type="checkbox" 
                    checked={isGlobal}
                    onChange={(e) => setIsGlobal(e.target.checked)}
                    className="w-4 h-4 text-red-600 rounded border-red-300 focus:ring-red-500"
                  />
                  <span className="font-bold text-red-700 dark:text-red-400 text-sm">{t('상단 배너에 노출되는 전체공지로 등록 (부장/이사/대표 전용)')}</span>
                </label>
              )}

              <div className="flex gap-3 pt-4">
                <button 
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl"
                >
                  {t('취소')}</button>
                <button 
                  type="submit"
                  disabled={isSubmitting || !title.trim() || !content.trim()}
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl disabled:opacity-50"
                >
                  {isSubmitting ? "등록 중..." : "등록하기"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  )
}

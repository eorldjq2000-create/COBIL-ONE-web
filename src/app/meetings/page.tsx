"use client"

import { useState, useEffect } from "react"
import { db } from "@/lib/firebase"
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, deleteDoc, doc, where } from "firebase/firestore"
import { useAuth } from "@/contexts/AuthContext"
import { useRouter } from "next/navigation"
import { Users, Plus, MessageSquare, ChevronRight, Loader2, Calendar, Trash2, Search } from "lucide-react"
import { toast } from "sonner"
import Link from "next/link"

interface Meeting {
  id: string
  title: string
  status: "ongoing" | "completed"
  created_at: any
  summary?: string
}

import { getPlanLimits } from "@/lib/planLimits"

export default function MeetingsPage() {
  const { appUser, isLoading: isAuthLoading } = useAuth()
  const router = useRouter()
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isCreating, setIsCreating] = useState(false)
  const [newTitle, setNewTitle] = useState("")
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [searchDate, setSearchDate] = useState("") // YYYY-MM-DD
  const [searchQuery, setSearchQuery] = useState("")

  const planLimits = getPlanLimits(appUser?.planType)

  if (!isAuthLoading && !planLimits.canUseMeetings) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center">
        <div className="bg-neutral-100 dark:bg-neutral-800 rounded-full p-6 mb-6">
          <Users className="w-12 h-12 text-neutral-400" />
        </div>
        <h2 className="text-2xl font-bold mb-4">?„ë¡œ ?Œëœ ê¸°ëŠ¥?…ë‹ˆ??/h2>
        <p className="text-neutral-500 mb-8 max-w-md">
          ?¨ë¼???Œì˜ ë°?AI ?”ì•½ ê¸°ëŠ¥?€ ?„ë¡œ ?Œëœ ?´ìƒ?ì„œ ?¬ìš©?????ˆìŠµ?ˆë‹¤.
          ??ë§ì? ê¸°ëŠ¥???´ìš©?˜ì‹œ?¤ë©´ ?”ê¸ˆ?œë? ?…ê·¸?ˆì´???´ì£¼?¸ìš”.
        </p>
        <Link 
          href="/billing"
          className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-6 py-3 rounded-xl transition-colors"
        >
          ?”ê¸ˆ???…ê·¸?ˆì´??
        </Link>
      </div>
    )
  }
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
      setMeetings(data)
      setIsLoading(false)
    }, (error) => {
      console.error("Firestore Error in Meetings:", error)
      if (error.message.includes("Missing or insufficient permissions")) {
        toast.error("?°ì´?°ë² ?´ìŠ¤ ?‘ê·¼ ê¶Œí•œ???†ìŠµ?ˆë‹¤. ê´€ë¦¬ìê°€ ê·œì¹™???…ë°?´íŠ¸?´ì•¼ ?©ë‹ˆ??")
      } else {
        toast.error("?Œì˜ ëª©ë¡??ë¶ˆëŸ¬?¤ì? ëª»í–ˆ?µë‹ˆ?? " + error.message)
      }
      setIsLoading(false)
    })
    
    return () => unsubscribe()
  }, [appUser?.company_code, searchDate])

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
        created_by_name: appUser.user_name
      })
      toast.success("?Œì˜ë°©ì´ ?ì„±?˜ì—ˆ?µë‹ˆ??")
      setIsModalOpen(false)
      setNewTitle("")
      router.push(`/meetings/${docRef.id}`)
    } catch (error) {
      console.error(error)
      toast.error("?Œì˜ ?ì„±???¤íŒ¨?ˆìŠµ?ˆë‹¤.")
    } finally {
      setIsCreating(false)
    }
  }

  const handleDeleteMeeting = async (e: React.MouseEvent, meetingId: string) => {
    e.preventDefault() // prevent navigating
    if (!appUser?.company_code) return
    if (!window.confirm("???Œì˜ ê¸°ë¡???•ë§ ?? œ?˜ì‹œê² ìŠµ?ˆê¹Œ? ?? œ ?„ì—??ë³µêµ¬?????†ìŠµ?ˆë‹¤.")) return

    try {
      await deleteDoc(doc(db, "Companies", appUser.company_code, "Meetings", meetingId))
      toast.success("?Œì˜ ê¸°ë¡???? œ?˜ì—ˆ?µë‹ˆ??")
    } catch (error: any) {
      console.error("Delete meeting error:", error)
      toast.error(error.message?.includes("permission") 
        ? "?ì‹ ???ì„±???Œì˜ë§??? œ?????ˆìŠµ?ˆë‹¤." 
        : "?? œ ì¤??¤ë¥˜ê°€ ë°œìƒ?ˆìŠµ?ˆë‹¤.")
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
            ?¨ë¼???Œì˜
          </h1>
          <p className="text-neutral-500 dark:text-neutral-400 mt-1">
            ?¤ì‹œê°?ì±„íŒ… ?Œì˜ë¥?ì§„í–‰?˜ê³  AIê°€ ?ë™?¼ë¡œ ?”ì•½??ê²°ê³¼ë¥??•ì¸?˜ì„¸??
          </p>
        </div>
        <button
          onClick={() => setIsModalOpen(true)}
          className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl flex items-center gap-2 font-medium transition-colors shrink-0"
        >
          <Plus className="w-5 h-5" />
          ???Œì˜ ?œì‘
        </button>
      </div>

      {/* ê²€??ë°?*/}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 mb-6 flex flex-col sm:flex-row gap-4 items-center">
        <div className="flex-1 w-full relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-neutral-400" />
          <input 
            type="text" 
            placeholder="?Œì˜ ?œëª©?´ë‚˜ ?”ì•½ ?´ìš© ê²€??.." 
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
            title="?¹ì • ? ì§œ ê²€??(ë¹„ì›Œ?ë©´ ìµœê·¼ 1ì£¼ì¼)"
          />
          {searchDate && (
            <button 
              onClick={() => setSearchDate("")}
              className="px-3 py-2 text-sm text-neutral-500 hover:text-neutral-900 dark:hover:text-white transition-colors"
            >
              ì´ˆê¸°??
            </button>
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
          <h3 className="text-base font-bold text-neutral-900 dark:text-white mb-1">ê²€?‰ëœ ?Œì˜ê°€ ?†ìŠµ?ˆë‹¤</h3>
          <p className="text-sm text-neutral-500">?¤ë¥¸ ? ì§œ??ê²€?‰ì–´ë¥??…ë ¥?´ë³´?¸ìš”.</p>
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
                      {meeting.status === 'ongoing' ? 'ì§„í–‰ì¤? : 'ì¢…ë£Œ??}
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
                    title="?? œ"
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

      {/* ???Œì˜ ?ì„± ëª¨ë‹¬ */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 w-full max-w-md border border-neutral-200 dark:border-neutral-800 shadow-xl">
            <h2 className="text-xl font-bold text-neutral-900 dark:text-white mb-4">???Œì˜ ?œì‘</h2>
            <form onSubmit={handleCreateMeeting}>
              <div className="mb-6">
                <label className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-2">
                  ?Œì˜ ì£¼ì œ (?œëª©)
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="?? ì£¼ê°„ ?…ë¬´ ë³´ê³ , ë°œì£¼ì²?ë¯¸íŒ… ??
                  className="w-full px-4 py-3 rounded-xl bg-neutral-100 dark:bg-neutral-800 border-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-3 text-neutral-600 dark:text-neutral-400 font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
                >
                  ì·¨ì†Œ
                </button>
                <button
                  type="submit"
                  disabled={isCreating || !newTitle.trim()}
                  className="flex-1 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl disabled:opacity-50 transition-colors flex justify-center items-center"
                >
                  {isCreating ? <Loader2 className="w-5 h-5 animate-spin" /> : "?Œì˜ë°??ì„±"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

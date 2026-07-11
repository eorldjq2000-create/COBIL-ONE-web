"use client"

import { useState, useEffect, useRef, use } from "react"
import { auth, db } from "@/lib/firebase"
import { collection, query, orderBy, onSnapshot, addDoc, serverTimestamp, doc, getDoc, updateDoc } from "firebase/firestore"
import { useAuth } from "@/contexts/AuthContext"
import { useRouter } from "next/navigation"
import { Send, Image as ImageIcon, Loader2, Bot, CheckCircle2, User, ChevronLeft } from "lucide-react"
import { toast } from "sonner"
import Link from "next/link"
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { getPlanLimits } from "@/lib/planLimits"

interface Message {
  id: string
  text: string
  image_url?: string
  sender_id: string
  sender_name: string
  created_at: any
}

interface Meeting {
  id: string
  title: string
  status: "ongoing" | "completed"
  created_at: any
  summary?: string
}

export default function MeetingRoomPage({ params }: { params: Promise<{ meeting_id: string }> }) {
  const { meeting_id } = use(params)
  const { appUser } = useAuth()
  const router = useRouter()
  
  const [meeting, setMeeting] = useState<Meeting | null>(null)
  const [messages, setMessages] = useState<Message[]>([])
  const [newMessage, setNewMessage] = useState("")
  const [isLoading, setIsLoading] = useState(true)
  const [isSending, setIsSending] = useState(false)
  const [isSummarizing, setIsSummarizing] = useState(false)
  
  const messagesEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!appUser?.company_code) return
    
    // Fetch Meeting Info
    const meetingRef = doc(db, "Companies", appUser.company_code, "Meetings", meeting_id)
    const unsubscribeMeeting = onSnapshot(meetingRef, (doc) => {
      if (doc.exists()) {
        setMeeting({ id: doc.id, ...doc.data() } as Meeting)
      } else {
        toast.error("존재하지 않는 회의방입니다.")
        router.push("/meetings")
      }
      setIsLoading(false)
    }, (error) => {
      console.error("Meeting doc snapshot error:", error)
      toast.error("회의실 정보를 불러오지 못했습니다. 오프라인이거나 권한이 없을 수 있습니다.")
      setIsLoading(false)
    })

    // Fetch Messages
    const q = query(
      collection(db, "Companies", appUser.company_code, "Meetings", meeting_id, "Messages"),
      orderBy("created_at", "asc")
    )
    
    const unsubscribeMessages = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Message[]
      setMessages(data)
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" })
      }, 100)
    }, (error) => {
      console.error("Messages snapshot error:", error)
      toast.error("메시지를 불러오지 못했습니다. 오프라인 상태일 수 있습니다.")
    })
    
    return () => {
      unsubscribeMeeting()
      unsubscribeMessages()
    }
  }, [appUser?.company_code, meeting_id, router])

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMessage.trim() || !appUser?.company_code || meeting?.status === 'completed') return
    
    const textToSend = newMessage.trim()
    setNewMessage("") // Optmistic clear
    setIsSending(true)
    
    try {
      await addDoc(collection(db, "Companies", appUser.company_code, "Meetings", meeting_id, "Messages"), {
        text: textToSend,
        sender_id: appUser.uid,
        sender_name: appUser.user_name,
        created_at: serverTimestamp()
      })
    } catch (error) {
      console.error(error)
      toast.error("메시지 전송 실패")
      setNewMessage(textToSend) // Restore on failure
    } finally {
      setIsSending(false)
    }
  }

  // Handle Image Upload (Converts to Base64 for simplicity in V1 instead of Firebase Storage to avoid extra rules setup, but ideally Firebase Storage is better. For now, base64 data URI to be passed directly to Gemini)
  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !appUser?.company_code || meeting?.status === 'completed') return

    // Ensure it's an image
    if (!file.type.startsWith("image/")) {
      toast.error("이미지 파일만 업로드 가능합니다.")
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error("5MB 이하의 이미지만 업로드 가능합니다.")
      return
    }

    const reader = new FileReader()
    reader.onloadend = async () => {
      const base64String = reader.result as string
      try {
        await addDoc(collection(db, "Companies", appUser.company_code, "Meetings", meeting_id, "Messages"), {
          text: "[이미지 업로드됨]",
          image_url: base64String, // Store base64 directly (Ok for small chat, better to use Storage later)
          sender_id: appUser.uid,
          sender_name: appUser.user_name,
          created_at: serverTimestamp()
        })
      } catch (error) {
        console.error("Image upload error", error)
        toast.error("이미지 업로드 실패 (용량이 너무 클 수 있습니다.)")
      }
    }
    reader.readAsDataURL(file)
  }

  const handleEndMeeting = async () => {
    if (!confirm("회의를 종료하시겠습니까? (종료 후에도 AI 요약을 진행할 수 있습니다)")) return
    if (!appUser?.company_code) return

    try {
      const meetingRef = doc(db, "Companies", appUser.company_code, "Meetings", meeting_id as string)
      await updateDoc(meetingRef, {
        status: "completed",
        ended_at: serverTimestamp()
      })
      toast.success("회의가 종료되었습니다.")
    } catch (error) {
      console.error(error)
      toast.error("회의 종료 실패")
    }
  }

  const handleSummarize = async () => {
    if (!confirm("AI 요약을 시작하시겠습니까?")) return
    if (!appUser?.company_code) return

    const planLimits = getPlanLimits(appUser?.planType)
    const limit = planLimits.maxAiSummariesPerMonth
    const currentMonth = new Date().toISOString().slice(0, 7)

    setIsSummarizing(true)

    try {
      // AI usage check
      const companyRef = doc(db, "Companies", appUser.company_code)
      const companySnap = await getDoc(companyRef)
      const companyData = companySnap.data()

      let currentCount = companyData?.ai_summary_usage_count || 0
      const usageMonth = companyData?.ai_summary_usage_month || ""

      if (usageMonth !== currentMonth) {
        currentCount = 0
      }

      if (currentCount >= limit) {
        if (limit === 2) {
          toast.error("이번 달 AI 요약 무료 한도(2회)를 모두 소진했습니다. 모듈 결제 시 월 10회, 프리미엄 가입 시 무제한 이용이 가능합니다.")
        } else if (limit === 10) {
          toast.error("이번 달 AI 요약 한도(10회)를 모두 소진했습니다. 무제한으로 이용하시려면 프리미엄 요금제로 업그레이드해 주세요.")
        } else {
          toast.error(`이번 달 AI 요약 한도(${limit}회)를 모두 소진했습니다. 무제한으로 이용하시려면 프리미엄으로 업그레이드하세요.`)
        }
        setIsSummarizing(false)
        return
      }

      // Increment usage
      await updateDoc(companyRef, {
        ai_summary_usage_count: currentCount + 1,
        ai_summary_usage_month: currentMonth
      })

      // API 라우트로 요약 요청 (Gemini)
      let promptText = "다음은 우리 회사의 실시간 회의(채팅) 기록입니다. 이 내용을 바탕으로 전문적이고 깔끔한 회의록을 작성해주세요.\n\n"
      promptText += "--- 회의 기록 ---\n"
      
      const contents: any[] = []
      const textParts: string[] = []

      messages.forEach(data => {
        if (data.image_url && typeof data.image_url === 'string') {
          textParts.push(`[${data.sender_name}님이 회의 자료(이미지)를 업로드했습니다]`)
          try {
            const match = data.image_url.match(/^data:(image\/[a-zA-Z]+);base64,(.+)$/)
            if (match) {
              contents.push({
                inlineData: {
                  data: match[2],
                  mimeType: match[1]
                }
              })
            }
          } catch (e) {
            console.error("Image parse error", e)
          }
        } else {
          textParts.push(`${data.sender_name}: ${data.text}`)
        }
      })

      promptText += textParts.join("\n")
      promptText += "\n------------------\n\n"
      promptText += "요청사항:\n"
      promptText += "1. 핵심 안건 및 회의 주제 요약\n"
      promptText += "2. 주요 논의 및 결정 사항\n"
      promptText += "3. 향후 계획 (담당자가 있다면 반드시 명시)\n"
      promptText += "4. 만약 첨부된 회의 자료(이미지)가 있다면, 그 속의 내용(그래프, 화이트보드, 문서 텍스트 등)을 시각적으로 읽어내어 요약에 반드시 반영할 것.\n"
      promptText += "5. 불필요한 인사말이나 잡담은 제외하고 마크다운 형식으로 보기 좋게 정리해줘."

      contents.unshift({ text: promptText })

      const idToken = await auth.currentUser?.getIdToken()
      const response = await fetch("/api/summarize", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Authorization": `Bearer ${idToken}`
        },
        body: JSON.stringify({ contents })
      })

      let data;
      const contentType = response.headers.get("content-type")
      if (contentType && contentType.includes("application/json")) {
        data = await response.json()
      } else {
        const text = await response.text()
        throw new Error(`서버 응답 오류 (${response.status}): ${text.slice(0, 50)}...`)
      }

      if (!response.ok) {
        throw new Error(data?.error || `API 요약 요청 실패 (${response.status})`)
      }

      const summary = data.summary

      const meetingRef = doc(db, "Companies", appUser.company_code, "Meetings", meeting_id as string)
      await updateDoc(meetingRef, {
        summary: summary,
      })

      toast.success("성공적으로 요약되었습니다!")
      
    } catch (error: any) {
      console.error(error)
      toast.error(`AI 요약 실패: ${error.message}`)
    } finally {
      setIsSummarizing(false)
    }
  }

  if (isLoading || !meeting) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
      </div>
    )
  }

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)] md:h-screen bg-neutral-50 dark:bg-black w-full">
      
      {/* Header */}
      <div className="bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 p-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/meetings" className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors shrink-0 text-neutral-500">
            <ChevronLeft className="w-5 h-5" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-neutral-900 dark:text-white truncate">
              {meeting.title}
            </h1>
            <div className="flex items-center gap-2 text-xs">
              <span className={`flex items-center gap-1 font-medium ${meeting.status === 'ongoing' ? 'text-blue-500' : 'text-neutral-500'}`}>
                <div className={`w-2 h-2 rounded-full ${meeting.status === 'ongoing' ? 'bg-blue-500 animate-pulse' : 'bg-neutral-400'}`} />
                {meeting.status === 'ongoing' ? '회의 진행중' : '회의 종료됨'}
              </span>
            </div>
          </div>
        </div>
        
        <div className="flex gap-2">
          {meeting.status === 'ongoing' && (
            <button
              onClick={handleEndMeeting}
              className="shrink-0 bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors"
            >
              <span className="hidden sm:inline">회의 종료</span>
              <span className="sm:hidden">종료</span>
            </button>
          )}
          {meeting.status === 'completed' && !meeting.summary && (
            <button
              onClick={handleSummarize}
              disabled={isSummarizing || messages.length === 0}
              className="shrink-0 bg-neutral-900 hover:bg-black dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black px-4 py-2 rounded-lg text-sm font-bold flex items-center gap-2 transition-colors disabled:opacity-50"
            >
              {isSummarizing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Bot className="w-4 h-4" />
              )}
              <span className="hidden sm:inline">AI 요약 생성</span>
              <span className="sm:hidden">요약</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        
        {/* 요약본 표시 (종료된 회의) */}
        {meeting.status === 'completed' && meeting.summary && (
          <div className="bg-blue-50 dark:bg-blue-900/10 border border-blue-200 dark:border-blue-800 rounded-2xl p-6 shadow-sm mb-8">
            <div className="flex items-center gap-2 mb-4">
              <Bot className="w-6 h-6 text-blue-600 dark:text-blue-400" />
              <h2 className="text-lg font-bold text-blue-900 dark:text-blue-300">AI 회의 요약 리포트</h2>
            </div>
            <div className="prose prose-sm dark:prose-invert max-w-none prose-blue">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {meeting.summary}
              </ReactMarkdown>
            </div>
          </div>
        )}

        {/* 채팅 메시지 목록 */}
        <div className="space-y-4">
          {messages.map((msg, index) => {
            const isMe = msg.sender_id === appUser?.uid
            const showName = index === 0 || messages[index - 1].sender_id !== msg.sender_id

            return (
              <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                {showName && (
                  <span className="text-xs text-neutral-500 mb-1 ml-1">{msg.sender_name}</span>
                )}
                <div className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-2 ${
                  isMe 
                    ? 'bg-blue-500 text-white rounded-tr-sm' 
                    : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white rounded-tl-sm'
                }`}>
                  {msg.image_url ? (
                    <div className="space-y-2">
                      <img src={msg.image_url} alt="Uploaded attachment" className="max-w-full rounded-lg max-h-64 object-contain" />
                      {msg.text !== "[이미지 업로드됨]" && <p className="text-sm whitespace-pre-wrap break-words">{msg.text}</p>}
                    </div>
                  ) : (
                    <p className="text-sm whitespace-pre-wrap break-words">{msg.text}</p>
                  )}
                </div>
              </div>
            )
          })}
          <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Input Area (Only if ongoing) */}
      {meeting.status === 'ongoing' && (
        <div className="bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 p-4 shrink-0">
          <form onSubmit={handleSendMessage} className="flex items-end gap-2">
            <label className="shrink-0 p-3 text-neutral-400 hover:text-blue-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl cursor-pointer transition-colors">
              <input 
                type="file" 
                accept="image/*" 
                className="hidden" 
                onChange={handleImageUpload}
              />
              <ImageIcon className="w-6 h-6" />
            </label>
            
            <div className="flex-1 bg-neutral-100 dark:bg-neutral-800 rounded-2xl border border-transparent focus-within:border-blue-500 transition-colors overflow-hidden flex items-end">
              <textarea
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    handleSendMessage(e)
                  }
                }}
                placeholder="메시지를 입력하세요... (Enter로 전송)"
                className="w-full max-h-32 min-h-[48px] bg-transparent border-none resize-none px-4 py-3 text-sm focus:ring-0 dark:text-white"
                rows={1}
              />
            </div>

            <button
              type="submit"
              disabled={isSending || !newMessage.trim()}
              className="shrink-0 p-3 bg-blue-500 hover:bg-blue-600 text-white rounded-xl disabled:opacity-50 transition-colors"
            >
              <Send className="w-5 h-5" />
            </button>
          </form>
        </div>
      )}
    </div>
  )
}

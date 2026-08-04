"use client"

import { useEffect, useState, useRef } from "react"
import { collection, query, onSnapshot, where, getDocs, doc } from "firebase/firestore"
import { db, auth } from "@/lib/firebase"
import { useAuth } from "@/contexts/AuthContext"
import { MessageCircle, X, Send, ArrowLeft, Search, Bot, ChevronLeft, ChevronRight, Calendar } from "lucide-react"
import FAQChatbot from "./FAQChatbot"
import { useLanguage } from "@/contexts/LanguageContext";

interface Message {
  id: string
  sender_uid: string
  sender_name: string
  content: string
  created_at: any
  chatId?: string
  readBy?: string[]
}

interface ChatUser {
  uid: string
  user_name: string
  rank?: string
  role?: string
}

export default function MessengerWidget() {
    const { t } = useLanguage();
  const { appUser } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  const [view, setView] = useState<'list' | 'chat'>('list')
  const [users, setUsers] = useState<ChatUser[]>([])
  const [selectedChat, setSelectedChat] = useState<ChatUser | 'global' | 'faq' | null>(null)
  
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState("")
  const [chatSearchQuery, setChatSearchQuery] = useState("")
  const [selectedDate, setSelectedDate] = useState<Date>(new Date())
  const scrollRef = useRef<HTMLDivElement>(null)

  const closeChat = () => {
    setIsOpen(false)
    setView('list')
    setChatSearchQuery('')
    setSelectedDate(new Date())
  }

  // Fetch users when widget opens
  useEffect(() => {
    if (!isOpen || !appUser?.company_code) return
    const fetchUsers = async () => {
      try {
        const q = query(collection(db, "Users"), where("company_code", "==", appUser.company_code))
        const snapshot = await getDocs(q)
        const data = snapshot.docs.map(doc => doc.data() as ChatUser)
        setUsers(data.filter(u => u.uid !== appUser.uid)) // exclude myself
      } catch (e) {
        console.error(e)
      }
    }
    fetchUsers()
  }, [isOpen, appUser?.company_code])

  // Fetch messages for selected chat
  useEffect(() => {
    if (view !== 'chat' || !selectedChat || !db || !appUser?.company_code) return
    const companyCode = appUser.company_code
    
    let chatId = "global"
    if (selectedChat !== 'global' && selectedChat !== 'faq') {
      chatId = [appUser.uid, selectedChat.uid].sort().join('_')
    }

    try {
      const startOfDay = new Date(selectedDate)
      startOfDay.setHours(0, 0, 0, 0)
      const endOfDay = new Date(selectedDate)
      endOfDay.setHours(23, 59, 59, 999)

      const q = query(
        collection(db, "Companies", companyCode, "Messenger"),
        where("created_at", ">=", startOfDay),
        where("created_at", "<=", endOfDay)
      )
      
      const unsubscribe = onSnapshot(q, (snapshot) => {
        let data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data({ serverTimestamps: "estimate" }) })) as Message[]
        
        // Client-side filtering for chatId
        data = data.filter(msg => {
          if (chatId === "global") {
            return !msg.chatId || msg.chatId === "global"
          } else {
            return msg.chatId === chatId
          }
        })
        
        // Auto-read logic
        const unreadDocs = snapshot.docs.filter(docSnap => {
          const d = docSnap.data();
          const isCurrentChat = (chatId === "global" && (!d.chatId || d.chatId === "global")) || (chatId !== "global" && d.chatId === chatId);
          return isCurrentChat && (!d.readBy || !d.readBy.includes(appUser?.uid || "unknown"));
        });

        const unreadIds = unreadDocs.map(d => d.id);
        if (unreadIds.length > 0) {
          auth.currentUser?.getIdToken().then(token => {
            fetch("/api/collaboration/messenger/read", {
              method: "POST",
              headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
              body: JSON.stringify({ messageIds: unreadIds })
            }).catch(console.error);
          }).catch(console.error);
        }
        
        // Sort client-side
        data.sort((a, b) => {
          const timeA = a.created_at?.toMillis() || 0
          const timeB = b.created_at?.toMillis() || 0
          return timeA - timeB
        })

        setMessages(data)
        setTimeout(() => {
          if (scrollRef.current) {
            scrollRef.current.scrollTop = scrollRef.current.scrollHeight
          }
        }, 10)
      }, (err) => {
        console.error("Messenger error:", err)
      })
      return () => unsubscribe()
    } catch(e) {
      console.error(e)
    }
  }, [view, selectedChat, appUser?.company_code, appUser?.uid, selectedDate])

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    const companyCode = appUser?.company_code
    if (!text.trim() || !selectedChat || !companyCode) return
    const content = text
    setText("")
    
    let chatId = "global"
    let receiver_uid = null
    if (selectedChat !== 'global' && selectedChat !== 'faq') {
      chatId = [appUser?.uid || '', selectedChat.uid].sort().join('_')
      receiver_uid = selectedChat.uid
    }

    try {
      const docData: any = {
        company_code: companyCode,
        sender_uid: appUser?.uid || "unknown",
        sender_name: appUser?.user_name || (appUser?.role === 'admin' ? "관리자" : "사용자"),
        receiver_uid: receiver_uid || null,
        chatId: chatId,
        content: content.trim()
      }
      
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/collaboration/messenger/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ docData })
      });
      if (!res.ok) throw new Error("API failed");
    } catch (e) {
      console.error(e)
    }
  }

  if (!appUser?.company_code) return null

  return (
    <>
      <button 
        onClick={() => setIsOpen(true)}
        className={`fixed bottom-6 right-6 p-4 bg-blue-600 text-white rounded-full shadow-2xl hover:bg-blue-700 transition-all z-50 hidden md:flex items-center justify-center group ${isOpen ? 'scale-0 opacity-0 pointer-events-none' : 'scale-100 opacity-100'}`}
      >
        <MessageCircle className="w-6 h-6" />
      </button>

      {isOpen && (
        <div className="fixed bottom-6 right-6 w-80 md:w-96 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-2xl flex flex-col z-50 overflow-hidden animate-in zoom-in-95" style={{ height: '500px', maxHeight: '80vh' }}>
          <div className="bg-blue-600 text-white p-4 flex justify-between items-center shrink-0">
            <div className="font-bold flex items-center gap-2">
              {view === 'chat' ? (
                <button onClick={() => setView('list')} className="hover:bg-blue-700 p-1 -ml-1 rounded-full transition-colors"><ArrowLeft className="w-5 h-5" /></button>
              ) : (
                <MessageCircle className="w-5 h-5" />
              )}
              {view === 'list' ? '사내 메신저' : (selectedChat === 'global' ? '사내 메신저 (전체)' : selectedChat === 'faq' ? '고객센터 FAQ 챗봇' : `${selectedChat?.user_name} 님`)}
            </div>
            <button onClick={closeChat} className="hover:bg-blue-700 p-1 rounded-full transition-colors"><X className="w-5 h-5" /></button>
          </div>
          
          {view === 'list' && (
            <div className="flex-1 relative overflow-y-auto p-3 bg-neutral-50 dark:bg-neutral-950 space-y-2">
               <div onClick={() => { setSelectedChat('global'); setView('chat') }} className="p-3 bg-white dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl cursor-pointer flex items-center gap-3 shadow-sm border border-transparent dark:border-neutral-800 transition-colors">
                  <div className="w-10 h-10 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center font-bold"><MessageCircle className="w-5 h-5" /></div>
                  <div className="font-medium text-neutral-800 dark:text-neutral-100">{t('전체 공용 채팅')}</div>
               </div>


               
               {users.map(u => (
                 <div key={u.uid} onClick={() => { setSelectedChat(u); setView('chat') }} className="p-3 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 rounded-xl cursor-pointer flex items-center gap-3 shadow-sm transition-colors">
                    <div className="w-10 h-10 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 rounded-full flex items-center justify-center font-bold">
                      {u.user_name.charAt(0)}
                    </div>
                    <div>
                      <div className="font-medium text-neutral-800 dark:text-neutral-100">{u.user_name} <span className="text-xs text-neutral-500 font-normal">{u.rank || (u.role === 'master' ? '대표' : '사원')}</span></div>
                      {u.role === 'master' && <div className="text-xs text-blue-500 font-medium">{t('관리자')}</div>}
                    </div>
                 </div>
               ))}
               {users.length === 0 && (
                 <div className="text-center text-neutral-400 text-sm mt-10">{t('등록된 사원이 없습니다.')}</div>
               )}
               
               {/* 챗봇 플로팅 버튼 (사내 메신저 내부 우측 하단) */}
               <button 
                 onClick={() => { setSelectedChat('faq'); setView('chat'); }}
                 className="absolute bottom-4 right-4 w-12 h-12 bg-indigo-600 text-white rounded-full shadow-lg hover:bg-indigo-700 flex items-center justify-center transition-transform hover:scale-105 z-10"
                 title={t('고객센터 FAQ 챗봇')}
               >
                 <Bot className="w-6 h-6" />
               </button>
            </div>
          )}

          {view === 'chat' && (
            selectedChat === 'faq' ? (
              <FAQChatbot />
            ) : (
            <>
              <div className="bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 p-2 shrink-0 flex flex-col gap-2">
                <div className="flex items-center justify-between px-1">
                  <button onClick={() => { const d = new Date(selectedDate); d.setDate(d.getDate() - 1); setSelectedDate(d) }} className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full text-neutral-500 transition-colors"><ChevronLeft className="w-5 h-5" /></button>
                  <div className="font-medium text-sm flex items-center gap-2 text-neutral-700 dark:text-neutral-300">
                    <Calendar className="w-4 h-4" />
                    {new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }).format(selectedDate)}
                    {new Date().toDateString() !== selectedDate.toDateString() && (
                      <button onClick={() => setSelectedDate(new Date())} className="text-[10px] bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-full hover:bg-blue-200 dark:hover:bg-blue-900/50 transition-colors">{t('오늘')}</button>
                    )}
                  </div>
                  <button 
                    onClick={() => { const d = new Date(selectedDate); d.setDate(d.getDate() + 1); setSelectedDate(d) }} 
                    disabled={new Date().toDateString() === selectedDate.toDateString()} 
                    className={`p-1 rounded-full transition-colors ${new Date().toDateString() === selectedDate.toDateString() ? 'text-neutral-300 dark:text-neutral-700' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500'}`}
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
                  <input
                    type="text"
                    value={chatSearchQuery}
                    onChange={e => setChatSearchQuery(e.target.value)}
                    placeholder={t('대화 내용 검색...')}
                    className="w-full pl-9 pr-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 border-none rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
                  />
                </div>
              </div>
              <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-neutral-50 dark:bg-neutral-950" ref={scrollRef}>
                {messages.length === 0 && (
                  <div className="text-center text-neutral-400 text-sm mt-10">{t('첫 메시지를 보내보세요!')}</div>
                )}
                {messages
                  .filter(msg => msg.content.toLowerCase().includes(chatSearchQuery.toLowerCase()))
                  .map(msg => {
                  const isMe = msg.sender_uid === appUser.uid
                  const totalMembers = selectedChat === 'global' ? users.length + 1 : 2;
                  const readCount = msg.readBy?.length || 0;
                  const unreadCount = Math.max(0, totalMembers - readCount);
                  const timeStr = msg.created_at?.toDate ? new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: 'numeric', hour12: true }).format(msg.created_at.toDate()) : '';

                  const senderUser = users.find(u => u.uid === msg.sender_uid);
                  const senderRank = isMe 
                    ? (appUser.rank || (appUser.role === 'master' ? '대표' : '사원')) 
                    : (senderUser?.rank || (senderUser?.role === 'master' ? '대표' : '사원'));

                  return (
                    <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                      <span className="text-xs text-neutral-500 mb-1 ml-1 font-medium">{msg.sender_name} <span className="font-normal opacity-75">{senderRank}</span></span>
                      <div className={`flex items-end gap-1.5 ${isMe ? 'flex-row-reverse' : 'flex-row'} max-w-full`}>
                        <div className={`px-4 py-2 rounded-2xl max-w-[80%] break-words text-sm shadow-sm ${isMe ? 'bg-blue-600 text-white rounded-tr-sm' : 'bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-tl-sm text-neutral-900 dark:text-neutral-100'}`}>
                          {msg.content}
                        </div>
                        <div className={`flex flex-col text-[10px] ${isMe ? 'items-end' : 'items-start'} gap-0 shrink-0 mb-1`}>
                          {unreadCount > 0 && <span className="text-yellow-500 font-bold">{unreadCount}</span>}
                          <span className="text-neutral-400">{timeStr}</span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>

              <form onSubmit={handleSend} className="p-3 bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 flex gap-2 shrink-0">
                <input 
                  type="text" 
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={t('메시지를 입력하세요...')}
                  className="flex-1 p-3 bg-neutral-100 dark:bg-neutral-800 border-none rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm dark:text-white"
                />
                <button type="submit" disabled={!text.trim()} className="p-3 bg-blue-600 text-white rounded-xl disabled:opacity-50 hover:bg-blue-700 transition-colors">
                  <Send className="w-5 h-5" />
                </button>
              </form>
            </>
            )
          )}
        </div>
      )}
    </>
  )
}

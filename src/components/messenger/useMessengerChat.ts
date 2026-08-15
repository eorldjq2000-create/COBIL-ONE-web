"use client"

import { useEffect, useState, useRef } from "react"
import { collection, query, onSnapshot, where, getDocs } from "firebase/firestore"
import { db } from "@/lib/firebase"
import type { AppUser } from "@/contexts/AuthContext"
import type { Message, ChatUser } from "./types"

interface UseMessengerChatParams {
  isOpen: boolean
  view: 'list' | 'chat'
  selectedChat: ChatUser | 'global' | 'faq' | null
  appUser: AppUser | null
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>
}

export function useMessengerChat({
  isOpen,
  view,
  selectedChat,
  appUser,
  apiFetch
}: UseMessengerChatParams) {
  const [users, setUsers] = useState<ChatUser[]>([])
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState("")
  const [chatSearchQuery, setChatSearchQuery] = useState("")
  const [selectedDate, setSelectedDate] = useState<Date>(new Date())
  const scrollRef = useRef<HTMLDivElement>(null)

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
  }, [isOpen, appUser?.company_code, appUser?.uid])

  // Fetch messages for selected chat
  useEffect(() => {
    if (view !== 'chat' || !selectedChat || !db || !appUser?.company_code) return
    const company_code = appUser.company_code
    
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
        collection(db, "Companies", company_code, "Messenger"),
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
          const d = docSnap.data()
          const isCurrentChat = (chatId === "global" && (!d.chatId || d.chatId === "global")) || (chatId !== "global" && d.chatId === chatId)
          return isCurrentChat && (!d.readBy || !d.readBy.includes(appUser?.uid || "unknown"))
        })

        const unreadIds = unreadDocs.map(d => d.id)
        if (unreadIds.length > 0) {
          apiFetch("/api/collaboration/messenger/read", {
            method: "POST",
            body: JSON.stringify({ messageIds: unreadIds })
          }).catch(console.error)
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
  }, [view, selectedChat, appUser?.company_code, appUser?.uid, selectedDate, apiFetch])

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault()
    const company_code = appUser?.company_code
    if (!text.trim() || !selectedChat || !company_code) return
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
        company_code: company_code,
        sender_uid: appUser?.uid || "unknown",
        sender_name: appUser?.user_name || (appUser?.role === 'admin' ? "관리자" : "사용자"),
        receiver_uid: receiver_uid || null,
        chatId: chatId,
        content: content.trim()
      }
      
      const res = await apiFetch("/api/collaboration/messenger/send", {
        method: "POST",
        body: JSON.stringify({ docData })
      })
      if (!res.ok) throw new Error("API failed")
    } catch (e) {
      console.error(e)
    }
  }

  const resetState = () => {
    setChatSearchQuery('')
    setSelectedDate(new Date())
  }

  return {
    users,
    messages,
    text,
    setText,
    chatSearchQuery,
    setChatSearchQuery,
    selectedDate,
    setSelectedDate,
    scrollRef,
    handleSend,
    resetState
  }
}

"use client"

import React, { RefObject } from "react"
import { Send, Search, ChevronLeft, ChevronRight, Calendar } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import type { AppUser } from "@/contexts/AuthContext"
import type { Message, ChatUser } from "./types"

interface MessengerChatViewProps {
  selectedChat: ChatUser | 'global' | 'faq' | null
  appUser: AppUser | null
  users: ChatUser[]
  messages: Message[]
  text: string
  setText: (text: string) => void
  chatSearchQuery: string
  setChatSearchQuery: (query: string) => void
  selectedDate: Date
  setSelectedDate: (date: Date) => void
  scrollRef: RefObject<HTMLDivElement | null>
  handleSend: (e: React.FormEvent) => void
}

export function MessengerChatView({
  selectedChat,
  appUser,
  users,
  messages,
  text,
  setText,
  chatSearchQuery,
  setChatSearchQuery,
  selectedDate,
  setSelectedDate,
  scrollRef,
  handleSend
}: MessengerChatViewProps) {
  const { t } = useLanguage()

  const isToday = new Date().toDateString() === selectedDate.toDateString()

  return (
    <>
      <div className="bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 p-2 shrink-0 flex flex-col gap-2">
        <div className="flex items-center justify-between px-1">
          <button 
            onClick={() => { const d = new Date(selectedDate); d.setDate(d.getDate() - 1); setSelectedDate(d) }} 
            className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full text-neutral-500 transition-colors"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <div className="font-medium text-sm flex items-center gap-2 text-neutral-700 dark:text-neutral-300">
            <Calendar className="w-4 h-4" />
            {new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric' }).format(selectedDate)}
            {!isToday && (
              <button 
                onClick={() => setSelectedDate(new Date())} 
                className="text-[10px] bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400 px-2 py-0.5 rounded-full hover:bg-blue-200 dark:hover:bg-blue-900/50 transition-colors"
              >
                {t('오늘')}
              </button>
            )}
          </div>
          <button 
            onClick={() => { const d = new Date(selectedDate); d.setDate(d.getDate() + 1); setSelectedDate(d) }} 
            disabled={isToday} 
            className={`p-1 rounded-full transition-colors ${isToday ? 'text-neutral-300 dark:text-neutral-700' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500'}`}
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
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-neutral-50 dark:bg-neutral-950" ref={scrollRef as React.RefObject<HTMLDivElement>}>
        {messages.length === 0 && (
          <div className="text-center text-neutral-400 text-sm mt-10">{t('첫 메시지를 보내보세요!')}</div>
        )}
        {messages
          .filter(msg => msg.content.toLowerCase().includes(chatSearchQuery.toLowerCase()))
          .map(msg => {
            const isMe = msg.sender_uid === appUser?.uid
            const totalMembers = selectedChat === 'global' ? users.length + 1 : 2
            const readCount = msg.readBy?.length || 0
            const unreadCount = Math.max(0, totalMembers - readCount)
            const timeStr = msg.created_at?.toDate ? new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: 'numeric', hour12: true }).format(msg.created_at.toDate()) : ''

            const senderUser = users.find(u => u.uid === msg.sender_uid)
            const senderRank = isMe 
              ? (appUser?.rank || (appUser?.role === 'master' ? '대표' : '사원')) 
              : (senderUser?.rank || (senderUser?.role === 'master' ? '대표' : '사원'))

            return (
              <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                <span className="text-xs text-neutral-500 mb-1 ml-1 font-medium">
                  {msg.sender_name} <span className="font-normal opacity-75">{senderRank}</span>
                </span>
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
}

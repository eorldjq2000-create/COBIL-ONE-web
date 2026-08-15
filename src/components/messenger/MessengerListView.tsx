"use client"

import { MessageCircle, Bot } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import type { ChatUser } from "./types"

interface MessengerListViewProps {
  users: ChatUser[]
  onSelectChat: (chat: ChatUser | 'global' | 'faq') => void
}

export function MessengerListView({
  users,
  onSelectChat
}: MessengerListViewProps) {
  const { t } = useLanguage()

  return (
    <div className="flex-1 relative overflow-y-auto p-3 bg-neutral-50 dark:bg-neutral-950 space-y-2">
      <div 
        onClick={() => onSelectChat('global')} 
        className="p-3 bg-white dark:bg-neutral-900 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl cursor-pointer flex items-center gap-3 shadow-sm border border-transparent dark:border-neutral-800 transition-colors"
      >
        <div className="w-10 h-10 bg-blue-100 text-blue-600 rounded-full flex items-center justify-center font-bold">
          <MessageCircle className="w-5 h-5" />
        </div>
        <div className="font-medium text-neutral-800 dark:text-neutral-100">{t('전체 공용 채팅')}</div>
      </div>

      {users.map(u => (
        <div 
          key={u.uid} 
          onClick={() => onSelectChat(u)} 
          className="p-3 bg-white dark:bg-neutral-900 border border-neutral-100 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 rounded-xl cursor-pointer flex items-center gap-3 shadow-sm transition-colors"
        >
          <div className="w-10 h-10 bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 rounded-full flex items-center justify-center font-bold">
            {u.user_name.charAt(0)}
          </div>
          <div>
            <div className="font-medium text-neutral-800 dark:text-neutral-100">
              {u.user_name} <span className="text-xs text-neutral-500 font-normal">{u.rank || (u.role === 'master' ? '대표' : '사원')}</span>
            </div>
            {u.role === 'master' && <div className="text-xs text-blue-500 font-medium">{t('관리자')}</div>}
          </div>
        </div>
      ))}
      
      {users.length === 0 && (
        <div className="text-center text-neutral-400 text-sm mt-10">{t('등록된 사원이 없습니다.')}</div>
      )}
      
      {/* 챗봇 플로팅 버튼 (사내 메신저 내부 우측 하단) */}
      <button 
        onClick={() => onSelectChat('faq')}
        className="absolute bottom-4 right-4 w-12 h-12 bg-indigo-600 text-white rounded-full shadow-lg hover:bg-indigo-700 flex items-center justify-center transition-transform hover:scale-105 z-10"
        title={t('고객센터 FAQ 챗봇')}
      >
        <Bot className="w-6 h-6" />
      </button>
    </div>
  )
}

"use client"

import { useState } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { MessageCircle, X, ArrowLeft } from "lucide-react"
import FAQChatbot from "./FAQChatbot"
import { useLanguage } from "@/contexts/LanguageContext"
import { useApiClient } from "@/lib/apiClient"
import type { ChatUser } from "./messenger/types"
import { useMessengerChat } from "./messenger/useMessengerChat"
import { MessengerListView } from "./messenger/MessengerListView"
import { MessengerChatView } from "./messenger/MessengerChatView"

export default function MessengerWidget() {
  const { t } = useLanguage()
  const { appUser } = useAuth()
  const apiFetch = useApiClient()
  const [isOpen, setIsOpen] = useState(false)
  const [view, setView] = useState<'list' | 'chat'>('list')
  const [selectedChat, setSelectedChat] = useState<ChatUser | 'global' | 'faq' | null>(null)

  const chat = useMessengerChat({
    isOpen,
    view,
    selectedChat,
    appUser,
    apiFetch
  })

  const closeChat = () => {
    setIsOpen(false)
    setView('list')
    chat.resetState()
  }

  const handleSelectChat = (targetChat: ChatUser | 'global' | 'faq') => {
    setSelectedChat(targetChat)
    setView('chat')
  }

  if (!appUser?.company_code) return null

  const getHeaderTitle = () => {
    if (view === 'list') return t('사내 메신저')
    if (selectedChat === 'global') return t('사내 메신저 (전체)')
    if (selectedChat === 'faq') return t('고객센터 FAQ 챗봇')
    return `${selectedChat?.user_name} 님`
  }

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
                <button onClick={() => setView('list')} className="hover:bg-blue-700 p-1 -ml-1 rounded-full transition-colors">
                  <ArrowLeft className="w-5 h-5" />
                </button>
              ) : (
                <MessageCircle className="w-5 h-5" />
              )}
              {getHeaderTitle()}
            </div>
            <button onClick={closeChat} className="hover:bg-blue-700 p-1 rounded-full transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
          
          {view === 'list' && (
            <MessengerListView 
              users={chat.users}
              onSelectChat={handleSelectChat}
            />
          )}

          {view === 'chat' && (
            selectedChat === 'faq' ? (
              <FAQChatbot />
            ) : (
              <MessengerChatView 
                selectedChat={selectedChat}
                appUser={appUser}
                users={chat.users}
                messages={chat.messages}
                text={chat.text}
                setText={chat.setText}
                chatSearchQuery={chat.chatSearchQuery}
                setChatSearchQuery={chat.setChatSearchQuery}
                selectedDate={chat.selectedDate}
                setSelectedDate={chat.setSelectedDate}
                scrollRef={chat.scrollRef}
                handleSend={chat.handleSend}
              />
            )
          )}
        </div>
      )}
    </>
  )
}

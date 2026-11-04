"use client";

import { RefObject } from "react";
import { Send, Search } from "lucide-react";
import { Message, ChatUser } from "./messengerTypes";

interface MessengerChatViewProps {
  chatSearchQuery: string;
  setChatSearchQuery: (q: string) => void;
  messages: Message[];
  scrollRef: RefObject<HTMLDivElement | null>;
  appUser: any;
  users: ChatUser[];
  selectedChat: ChatUser | 'global' | 'faq' | null;
  text: string;
  setText: (t: string) => void;
  onSend: (e: React.FormEvent) => void;
}

export function MessengerChatView({
  chatSearchQuery,
  setChatSearchQuery,
  messages,
  scrollRef,
  appUser,
  users,
  selectedChat,
  text,
  setText,
  onSend,
}: MessengerChatViewProps) {
  return (
    <>
      <div className="bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 p-2 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={chatSearchQuery}
            onChange={e => setChatSearchQuery(e.target.value)}
            placeholder="대화 내용 검색..."
            className="w-full pl-9 pr-3 py-1.5 bg-neutral-100 dark:bg-neutral-800 border-none rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 dark:text-white"
          />
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-neutral-50 dark:bg-neutral-950" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="text-center text-neutral-400 text-sm mt-10">첫 메시지를 보내보세요!</div>
        )}
        {messages
          .filter(msg => msg.content.toLowerCase().includes(chatSearchQuery.toLowerCase()))
          .map(msg => {
            const isMe = msg.sender_uid === appUser.uid;
            const totalMembers = selectedChat === 'global' ? users.length + 1 : 2;
            const readCount = msg.readBy?.length || 0;
            const unreadCount = Math.max(0, totalMembers - readCount);
            const timeStr = msg.created_at?.toDate
              ? new Intl.DateTimeFormat('ko-KR', { hour: 'numeric', minute: 'numeric', hour12: true, timeZone: 'Asia/Seoul' }).format(msg.created_at.toDate())
              : '';

            const senderUser = users.find(u => u.uid === msg.sender_uid);
            const senderRank = isMe 
              ? (appUser.rank || (appUser.role === 'master' ? '대표' : '사원')) 
              : (senderUser?.rank || (senderUser?.role === 'master' ? '대표' : '사원'));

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
            );
          })}
      </div>

      <form onSubmit={onSend} className="p-3 bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 flex gap-2 shrink-0">
        <input 
          type="text" 
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="메시지를 입력하세요..."
          className="flex-1 p-3 bg-neutral-100 dark:bg-neutral-800 border-none rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm dark:text-white"
        />
        <button type="submit" disabled={!text.trim()} className="p-3 bg-blue-600 text-white rounded-xl disabled:opacity-50 hover:bg-blue-700 transition-colors">
          <Send className="w-5 h-5" />
        </button>
      </form>
    </>
  );
}

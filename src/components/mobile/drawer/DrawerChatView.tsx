"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Send } from 'lucide-react';
import { ChatUser, MessageItem } from './types';

interface DrawerChatViewProps {
  messages: MessageItem[];
  currentUid: string;
  text: string;
  setText: (t: string) => void;
  onSendChat: (e: React.FormEvent) => void;
}

export function DrawerChatView({
  messages,
  currentUid,
  text,
  setText,
  onSendChat
}: DrawerChatViewProps) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col h-full justify-between">
      <div className="flex-1 overflow-y-auto space-y-3 pr-1">
        {messages.length === 0 ? (
          <div className="text-center text-neutral-500 text-xs py-12">{t('첫 메시지를 입력해 보세요!')}</div>
        ) : (
          messages.map(m => (
            <div key={m.id} className={`flex flex-col ${m.sender_uid === currentUid ? 'items-end' : 'items-start'}`}>
              {m.sender_uid !== currentUid && (
                <span className="text-[10px] text-neutral-400 mb-1 font-bold">{m.sender_name}</span>
              )}
              <div
                className={`px-3.5 py-2.5 rounded-2xl text-xs max-w-[85%] whitespace-pre-wrap break-words font-medium ${
                  m.sender_uid === currentUid
                    ? 'bg-blue-600 text-white rounded-tr-xs'
                    : 'bg-neutral-800 text-neutral-100 rounded-tl-xs border border-white/5'
                }`}
              >
                {m.content}
              </div>
            </div>
          ))
        )}
      </div>
      <form onSubmit={onSendChat} className="mt-3 flex gap-2 pt-3 border-t border-white/10">
        <input
          type="text"
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={t('메시지를 입력하세요...')}
          className="flex-1 px-3.5 py-2.5 bg-neutral-900 border border-white/10 rounded-xl text-xs text-white outline-none focus:border-blue-500"
        />
        <button
          type="submit"
          disabled={!text.trim()}
          className="p-2.5 bg-blue-600 text-white rounded-xl disabled:opacity-40"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}

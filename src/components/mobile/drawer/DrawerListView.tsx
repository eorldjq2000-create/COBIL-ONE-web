"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { MessageCircle, Users, Bot } from 'lucide-react';
import { ChatUser } from './types';

interface DrawerListViewProps {
  users: ChatUser[];
  onSelectChat: (target: ChatUser | 'global' | 'faq') => void;
}

export function DrawerListView({ users, onSelectChat }: DrawerListViewProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-3">
      <div
        onClick={() => onSelectChat('global')}
        className="p-3 bg-blue-900/30 border border-blue-500/30 hover:bg-blue-900/50 rounded-2xl cursor-pointer flex items-center gap-3"
      >
        <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center font-bold text-white">
          <MessageCircle className="w-5 h-5" />
        </div>
        <div>
          <h4 className="font-bold text-sm">{t('전체 공용 채팅')}</h4>
          <p className="text-[11px] text-neutral-400">{t('전체 임직원 채널')}</p>
        </div>
      </div>

      <div className="text-xs font-bold text-neutral-400 pt-2 flex items-center gap-1">
        <Users className="w-3.5 h-3.5" />
        {t('사원 1:1 대화')}
      </div>
      {users.map(u => (
        <div
          key={u.uid}
          onClick={() => onSelectChat(u)}
          className="p-3 bg-neutral-900 border border-white/5 hover:border-blue-500/50 rounded-2xl cursor-pointer flex items-center gap-3"
        >
          <div className="w-10 h-10 bg-neutral-800 rounded-full flex items-center justify-center font-bold text-blue-400">
            {u.user_name.charAt(0)}
          </div>
          <div>
            <h4 className="font-bold text-xs">
              {u.user_name}{' '}
              <span className="text-[10px] text-neutral-400 font-normal">
                {u.rank || (u.role === 'master' ? '대표' : '사원')}
              </span>
            </h4>
          </div>
        </div>
      ))}

      <button
        onClick={() => onSelectChat('faq')}
        className="fixed bottom-6 right-6 w-12 h-12 bg-indigo-600 text-white rounded-full shadow-2xl flex items-center justify-center z-10"
      >
        <Bot className="w-6 h-6" />
      </button>
    </div>
  );
}

"use client";

import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, ArrowLeft } from 'lucide-react';
import { collection, query, where, getDocs, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { isLocalInstallMode } from '@/lib/local/localMode';
import { useApiClient } from '@/lib/apiClient';
import FAQChatbot from '@/components/FAQChatbot';
import { ChatUser, MessageItem } from './drawer/types';
import { DrawerListView } from './drawer/DrawerListView';
import { DrawerChatView } from './drawer/DrawerChatView';
import { useDrawerSwipe } from './drawer/useDrawerSwipe';

export default function MobileRightDrawer() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'notifications'>('chat');
  const [view, setView] = useState<'list' | 'chat'>('list');
  const [users, setUsers] = useState<ChatUser[]>([]);
  const [selectedChat, setSelectedChat] = useState<ChatUser | 'global' | 'faq' | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [text, setText] = useState('');

  const {
    isDragging,
    transformStyle,
    handleTouchStart,
    handleTouchMove,
    handleEdgeTouchEnd,
    handleDrawerTouchEnd
  } = useDrawerSwipe(isOpen, setIsOpen);

  useEffect(() => {
    document.body.classList.toggle('drawer-open', isOpen);
    window.dispatchEvent(new CustomEvent('mobile_drawer_state', { detail: { open: isOpen } }));
  }, [isOpen]);

  useEffect(() => {
    if (isLocalInstallMode() || !db || !isOpen || !appUser?.company_code) return;
    getDocs(query(collection(db, "Users"), where("company_code", "==", appUser.company_code)))
      .then(snap => setUsers(snap.docs.map(d => d.data() as ChatUser).filter(u => u.uid !== appUser.uid)))
      .catch(console.error);
  }, [isOpen, appUser?.company_code]);

  useEffect(() => {
    if (isLocalInstallMode() || !db || !isOpen || view !== 'chat' || !selectedChat || !appUser?.company_code) return;
    let chatId = "global";
    if (selectedChat !== 'global' && selectedChat !== 'faq') {
      chatId = [appUser.uid, selectedChat.uid].sort().join('_');
    }

    const constraints: any[] = [where("chatId", "==", chatId)];
    if (chatId !== "global") {
      constraints.push(where("participants", "array-contains", appUser.uid));
    }
    constraints.push(orderBy("created_at", "desc"), limit(30));

    const unsub = onSnapshot(
      query(collection(db, "Companies", appUser.company_code, "Messenger"), ...constraints),
      snap => setMessages(snap.docs.map(d => ({ id: d.id, ...d.data() } as MessageItem)).reverse())
    );
    return () => unsub();
  }, [isOpen, view, selectedChat, appUser]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !appUser?.company_code || !selectedChat) return;
    const content = text.trim();
    setText('');

    let chatId = "global";
    let receiverUid = null;
    if (selectedChat !== 'global' && selectedChat !== 'faq') {
      chatId = [appUser.uid, selectedChat.uid].sort().join('_');
      receiverUid = selectedChat.uid;
    }

    try {
      await apiFetch("/api/collaboration/messenger/send", {
        method: "POST",
        body: JSON.stringify({ docData: { company_code: appUser.company_code, sender_uid: appUser.uid, sender_name: appUser.user_name || "사용자", receiver_uid: receiverUid, chatId, content } })
      });
    } catch (err) { console.error(err); }
  };

  if (!appUser) return null;

  return (
    <>
      <div 
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleEdgeTouchEnd}
        className="fixed right-0 top-0 bottom-0 w-[50px] z-40 md:hidden"
      />

      <div 
        onClick={() => setIsOpen(true)} 
        className="fixed right-0 top-1/2 -translate-y-1/2 z-30 w-3 h-16 bg-blue-600/80 backdrop-blur-md rounded-l-full shadow-lg flex items-center justify-center cursor-pointer md:hidden active:scale-95 transition-all"
      >
        <div className="w-1 h-6 bg-white dark:bg-neutral-950/70 rounded-full" />
      </div>

      {isOpen && (
        <div onClick={() => setIsOpen(false)} className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 md:hidden" />
      )}

      <div 
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleDrawerTouchEnd}
        style={transformStyle}
        className={`fixed top-0 right-0 bottom-0 z-50 w-[88vw] max-w-sm bg-[#121318] text-white shadow-2xl flex flex-col ${isDragging ? '' : 'transition-transform duration-300'} md:hidden ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}
      >
        <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between bg-black/40">
          {view === 'chat' && activeTab === 'chat' ? (
            <button onClick={() => setView('list')} className="p-1 text-neutral-400 hover:text-white flex items-center gap-1 text-xs font-bold">
              <ArrowLeft className="w-4 h-4" />{t('목록으로')}
            </button>
          ) : (
            <div className="flex gap-1 p-1 bg-white dark:bg-neutral-950/5 rounded-xl border border-white/10 text-xs font-bold">
              <button onClick={() => setActiveTab('chat')} className={`px-3 py-1 rounded-lg ${activeTab === 'chat' ? 'bg-blue-600 text-white' : 'text-neutral-400'}`}>{t('사내톡')}</button>
              <button onClick={() => setActiveTab('notifications')} className={`px-3 py-1 rounded-lg ${activeTab === 'notifications' ? 'bg-blue-600 text-white' : 'text-neutral-400'}`}>{t('알림')}</button>
            </div>
          )}
          <button onClick={() => setIsOpen(false)} className="p-2 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 relative">
          {activeTab === 'chat' ? (
            view === 'list' ? (
              <DrawerListView users={users} onSelectChat={(c) => { setSelectedChat(c); setView('chat'); }} />
            ) : selectedChat === 'faq' ? (
              <FAQChatbot />
            ) : (
              <DrawerChatView messages={messages} currentUid={appUser.uid} text={text} setText={setText} onSendChat={handleSendChat} />
            )
          ) : <div className="text-xs text-neutral-400 text-center py-12">{t('새로운 알림이 없습니다.')}</div>}
        </div>
      </div>
    </>
  );
}

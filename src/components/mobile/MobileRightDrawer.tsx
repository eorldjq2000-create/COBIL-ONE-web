"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, MessageCircle, Bell, Send, ArrowLeft, Bot, Users } from 'lucide-react';
import { collection, query, where, getDocs, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useApiClient } from '@/lib/apiClient';
import FAQChatbot from '@/components/FAQChatbot';

interface ChatUser { uid: string; user_name: string; rank?: string; role?: string; }
interface MessageItem { id: string; sender_name: string; content: string; created_at: any; sender_uid: string; }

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
  
  const touchStartX = useRef<number>(0);
  const touchStartY = useRef<number>(0);
  const [sensitivity, setSensitivity] = useState<number>(60);
  const [dragOffset, setDragOffset] = useState<number | null>(null);

  useEffect(() => {
    const loadSensitivity = () => {
      if (typeof window !== "undefined") {
        const saved = localStorage.getItem("swipe_sensitivity") || "medium";
        if (saved === "off") setSensitivity(999999);
        else if (saved === "30" || saved === "high") setSensitivity(30);
        else if (saved === "80" || saved === "low") setSensitivity(100);
        else setSensitivity(60);
      }
    };
    loadSensitivity();
    window.addEventListener("swipeSensitivityChanged", loadSensitivity);
    return () => window.removeEventListener("swipeSensitivityChanged", loadSensitivity);
  }, []);

  useEffect(() => {
    document.body.classList.toggle('drawer-open', isOpen);
    window.dispatchEvent(new CustomEvent('mobile_drawer_state', { detail: { open: isOpen } }));
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !appUser?.company_code) return;
    getDocs(query(collection(db, "Users"), where("company_code", "==", appUser.company_code)))
      .then(snap => setUsers(snap.docs.map(d => d.data() as ChatUser).filter(u => u.uid !== appUser.uid)))
      .catch(console.error);
  }, [isOpen, appUser?.company_code]);

  useEffect(() => {
    if (!isOpen || view !== 'chat' || !selectedChat || !appUser?.company_code) return;
    let chatId = "global";
    if (selectedChat !== 'global' && selectedChat !== 'faq') {
      chatId = [appUser.uid, selectedChat.uid].sort().join('_');
    }

    const unsub = onSnapshot(
      query(collection(db, "Companies", appUser.company_code, "Messenger"), where("chatId", "==", chatId), orderBy("created_at", "desc"), limit(30)),
      snap => setMessages(snap.docs.map(d => ({ id: d.id, ...d.data() } as MessageItem)).reverse())
    );
    return () => unsub();
  }, [isOpen, view, selectedChat, appUser]);

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (touch) {
      touchStartX.current = touch.clientX;
      touchStartY.current = touch.clientY;
      setDragOffset(0);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    if (!touch) return;
    const diffX = touch.clientX - touchStartX.current;
    const diffY = touch.clientY - touchStartY.current;

    if (Math.abs(diffX) > Math.abs(diffY)) {
      if (!isOpen) {
        // 오른쪽 edge에서 왼쪽으로 드래그 열기: 0 ~ diffX (diffX는 음수)
        // 오프셋: clamp to -384 ~ 0 (w-[88vw] max-w-sm 은 최대 384px)
        const offset = Math.max(-384, Math.min(0, diffX));
        setDragOffset(offset);
      } else {
        // 열린 상태에서 오른쪽으로 드래그 닫기: 0 ~ diffX (diffX는 양수)
        // 오프셋: clamp to 0 ~ 384
        const offset = Math.max(0, Math.min(384, diffX));
        setDragOffset(offset);
      }
    }
  };

  const handleEdgeTouchEnd = (e: React.TouchEvent) => {
    const touch = e.changedTouches[0];
    if (touch && dragOffset !== null) {
      const diffX = touch.clientX - touchStartX.current;
      const diffY = touch.clientY - touchStartY.current;

      // Swiping left from right edge (diffX < -sensitivity)
      if (Math.abs(diffX) > Math.abs(diffY) && diffX < -sensitivity) {
        setIsOpen(true);
      }
    }
    setDragOffset(null);
  };

  const handleDrawerTouchEnd = (e: React.TouchEvent) => {
    const touch = e.changedTouches[0];
    if (touch && dragOffset !== null) {
      const diffX = touch.clientX - touchStartX.current;
      const diffY = touch.clientY - touchStartY.current;

      // Swiping right to close (diffX > sensitivity)
      if (Math.abs(diffX) > Math.abs(diffY) && diffX > sensitivity) {
        setIsOpen(false);
      }
    }
    setDragOffset(null);
  };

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

  const isDragging = dragOffset !== null && dragOffset !== undefined;
  let transformStyle: React.CSSProperties = {};
  if (isDragging) {
    if (!isOpen) {
      // 닫힌 상태에서 왼쪽으로 당기기: 100% (또는 패널 폭)에서 + dragOffset (dragOffset은 음수)
      // inline calc 사용: translateX(calc(100% + ${dragOffset}px))
      transformStyle = { transform: `translateX(calc(100% + ${dragOffset}px))`, transition: 'none' };
    } else {
      // 열린 상태에서 오른쪽으로 밀기: 0px + dragOffset (dragOffset은 양수)
      transformStyle = { transform: `translateX(${dragOffset}px)`, transition: 'none' };
    }
  }

  return (
    <>
      {/* Right Edge Touch Zone for Swipe Open */}
      <div 
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleEdgeTouchEnd}
        className="fixed right-0 top-0 bottom-0 w-[28px] z-40 md:hidden"
      />

      {/* Visible Handle Tab (Clickable) */}
      <div 
        onClick={() => setIsOpen(true)} 
        className="fixed right-0 top-1/2 -translate-y-1/2 z-30 w-3 h-16 bg-blue-600/80 backdrop-blur-md rounded-l-full shadow-lg flex items-center justify-center cursor-pointer md:hidden active:scale-95 transition-all"
      >
        <div className="w-1 h-6 bg-white/70 rounded-full" />
      </div>

      {/* Backdrop */}
      {isOpen && (
        <div 
          onClick={() => setIsOpen(false)} 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 md:hidden" 
        />
      )}

      {/* Drawer Panel */}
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
            <div className="flex gap-1 p-1 bg-white/5 rounded-xl border border-white/10 text-xs font-bold">
              <button onClick={() => setActiveTab('chat')} className={`px-3 py-1 rounded-lg ${activeTab === 'chat' ? 'bg-blue-600 text-white' : 'text-neutral-400'}`}>{t('사내톡')}</button>
              <button onClick={() => setActiveTab('notifications')} className={`px-3 py-1 rounded-lg ${activeTab === 'notifications' ? 'bg-blue-600 text-white' : 'text-neutral-400'}`}>{t('알림')}</button>
            </div>
          )}
          <button onClick={() => setIsOpen(false)} className="p-2 text-neutral-400 hover:text-white"><X className="w-5 h-5" /></button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 relative">
          {activeTab === 'chat' ? (
            view === 'list' ? (
              <div className="space-y-3">
                <div onClick={() => { setSelectedChat('global'); setView('chat'); }} className="p-3 bg-blue-900/30 border border-blue-500/30 hover:bg-blue-900/50 rounded-2xl cursor-pointer flex items-center gap-3">
                  <div className="w-10 h-10 bg-blue-600 rounded-full flex items-center justify-center font-bold text-white"><MessageCircle className="w-5 h-5" /></div>
                  <div><h4 className="font-bold text-sm">{t('전체 공용 채팅')}</h4><p className="text-[11px] text-neutral-400">{t('전체 임직원 채널')}</p></div>
                </div>

                <div className="text-xs font-bold text-neutral-400 pt-2 flex items-center gap-1"><Users className="w-3.5 h-3.5" />{t('사원 1:1 대화')}</div>
                {users.map(u => (
                  <div key={u.uid} onClick={() => { setSelectedChat(u); setView('chat'); }} className="p-3 bg-neutral-900 border border-white/5 hover:border-blue-500/50 rounded-2xl cursor-pointer flex items-center gap-3">
                    <div className="w-10 h-10 bg-neutral-800 rounded-full flex items-center justify-center font-bold text-blue-400">{u.user_name.charAt(0)}</div>
                    <div><h4 className="font-bold text-xs">{u.user_name} <span className="text-[10px] text-neutral-400 font-normal">{u.rank || (u.role === 'master' ? '대표' : '사원')}</span></h4></div>
                  </div>
                ))}

                <button onClick={() => { setSelectedChat('faq'); setView('chat'); }} className="fixed bottom-6 right-6 w-12 h-12 bg-indigo-600 text-white rounded-full shadow-2xl flex items-center justify-center z-10"><Bot className="w-6 h-6" /></button>
              </div>
            ) : selectedChat === 'faq' ? (
              <FAQChatbot />
            ) : (
              <div className="flex flex-col h-full justify-between">
                <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                  {messages.length === 0 ? <div className="text-center text-neutral-500 text-xs py-12">{t('첫 메시지를 입력해 보세요!')}</div> : messages.map(m => (
                    <div key={m.id} className={`flex flex-col ${m.sender_uid === appUser.uid ? 'items-end' : 'items-start'}`}>
                      {m.sender_uid !== appUser.uid && <span className="text-[10px] text-neutral-400 mb-1 font-bold">{m.sender_name}</span>}
                      <div className={`px-3.5 py-2.5 rounded-2xl text-xs max-w-[85%] whitespace-pre-wrap break-words font-medium ${m.sender_uid === appUser.uid ? 'bg-blue-600 text-white rounded-tr-xs' : 'bg-neutral-800 text-neutral-100 rounded-tl-xs border border-white/5'}`}>{m.content}</div>
                    </div>
                  ))}
                </div>
                <form onSubmit={handleSendChat} className="mt-3 flex gap-2 pt-3 border-t border-white/10">
                  <input type="text" value={text} onChange={e => setText(e.target.value)} placeholder={t('메시지를 입력하세요...')} className="flex-1 px-3.5 py-2.5 bg-neutral-900 border border-white/10 rounded-xl text-xs text-white outline-none focus:border-blue-500" />
                  <button type="submit" disabled={!text.trim()} className="p-2.5 bg-blue-600 text-white rounded-xl disabled:opacity-40"><Send className="w-4 h-4" /></button>
                </form>
              </div>
            )
          ) : <div className="text-xs text-neutral-400 text-center py-12">{t('새로운 알림이 없습니다.')}</div>}
        </div>
      </div>
    </>
  );
}

"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, MessageCircle, Bell, Send } from 'lucide-react';
import { collection, query, onSnapshot, orderBy, limit } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  created_at: any;
  is_read: boolean;
}

interface MessageItem {
  id: string;
  sender_name: string;
  content: string;
  created_at: any;
  sender_uid: string;
}

export default function MobileRightDrawer() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'chat' | 'notifications'>('chat');
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [text, setText] = useState('');
  
  const touchStartX = useRef<number>(0);
  const touchStartY = useRef<number>(0);

  // 1. 드로어 상태 전역 디스패치 및 키보드/스크롤 방어
  useEffect(() => {
    document.body.classList.toggle('drawer-open', isOpen);
    document.body.style.overflow = isOpen ? 'hidden' : '';
    
    window.dispatchEvent(
      new CustomEvent('mobile_drawer_state', { detail: { open: isOpen } })
    );

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    if (isOpen) window.addEventListener('keydown', handleEsc);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', handleEsc);
    };
  }, [isOpen]);

  // 2. 우측 제스처 스와이프 열기/닫기 감지
  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      touchStartX.current = e.touches[0].clientX;
      touchStartY.current = e.touches[0].clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const deltaX = touchStartX.current - e.changedTouches[0].clientX;
      const deltaY = touchStartY.current - e.changedTouches[0].clientY;
      const isHorizontal = Math.abs(deltaX) > Math.abs(deltaY) * 1.5;

      if (!isOpen && touchStartX.current > window.innerWidth * 0.8 && deltaX > 50 && isHorizontal) {
        setIsOpen(true);
      }
      if (isOpen && deltaX < -50 && isHorizontal) {
        setIsOpen(false);
      }
    };

    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchend', handleTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isOpen]);

  // 3. Firestore 실시간 메시지 및 알림 구독
  useEffect(() => {
    if (!isOpen || !appUser) return;

    const unsubMsg = appUser.company_code
      ? onSnapshot(
          query(
            collection(db, "Companies", appUser.company_code, "Messenger"),
            orderBy("created_at", "desc"),
            limit(25)
          ),
          (snapshot) => {
            const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as MessageItem));
            setMessages(list.reverse());
          }
        )
      : () => {};

    const unsubNote = onSnapshot(
      query(
        collection(db, "Users", appUser.uid, "Notifications"),
        orderBy("created_at", "desc"),
        limit(25)
      ),
      (snapshot) => {
        const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as NotificationItem));
        setNotifications(list);
      }
    );

    return () => {
      unsubMsg();
      unsubNote();
    };
  }, [appUser, isOpen]);

  // 4. 사내톡 메시지 전송 처리
  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !appUser?.company_code) return;

    setText('');
    try {
      const token = await auth.currentUser?.getIdToken();
      await fetch("/api/collaboration/messenger/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          docData: {
            company_code: appUser.company_code,
            sender_uid: appUser.uid,
            sender_name: appUser.user_name || "사용자",
            chatId: "global",
            content: trimmed
          }
        })
      });
    } catch (err) {
      console.error("Failed to send chat:", err);
    }
  };

  if (!appUser) return null;
  const unreadCount = notifications.filter(n => !n.is_read).length;

  return (
    <>
      {/* 우측 엣지 핸들 버튼 */}
      <div 
        onClick={() => setIsOpen(true)} 
        className="fixed right-0 top-1/2 -translate-y-1/2 z-30 w-3 h-16 bg-blue-600/80 backdrop-blur-md rounded-l-full shadow-lg flex items-center justify-center cursor-pointer md:hidden active:scale-95 transition-all"
      >
        <div className="w-1 h-6 bg-white/70 rounded-full" />
      </div>

      {/* 배경 오버레이 */}
      {isOpen && (
        <div 
          onClick={() => setIsOpen(false)} 
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 transition-opacity duration-300 md:hidden" 
        />
      )}

      {/* 슬라이드 패널 */}
      <div className={`fixed top-0 right-0 bottom-0 z-50 w-[88vw] max-w-sm bg-[#121318] text-white shadow-2xl flex flex-col transition-transform duration-300 ease-out md:hidden ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}>
        
        {/* 상단 탭 헤더 */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between bg-black/40">
          <div className="flex items-center gap-1 p-1 bg-white/5 rounded-xl border border-white/10">
            <button 
              onClick={() => setActiveTab('chat')} 
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'chat' ? 'bg-blue-600 text-white shadow-md' : 'text-neutral-400'}`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {t('사내톡')}
            </button>
            <button 
              onClick={() => setActiveTab('notifications')} 
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all relative ${activeTab === 'notifications' ? 'bg-blue-600 text-white shadow-md' : 'text-neutral-400'}`}
            >
              <Bell className="w-3.5 h-3.5" />
              {t('알림')}
              {unreadCount > 0 && <span className="w-2 h-2 bg-red-500 rounded-full" />}
            </button>
          </div>
          <button onClick={() => setIsOpen(false)} className="p-2 text-neutral-400 hover:text-white rounded-full">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 대화 및 알림 스크롤 영역 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {activeTab === 'chat' ? (
            <div className="flex flex-col h-full justify-between">
              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-neutral-500 text-xs">
                    <MessageCircle className="w-8 h-8 mb-2 opacity-40" />
                    {t('아직 사내톡 메시지가 없습니다.')}
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMe = m.sender_uid === appUser.uid;
                    return (
                      <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                        {!isMe && <span className="text-[10px] text-neutral-400 mb-1 ml-1 font-bold">{m.sender_name}</span>}
                        <div className={`px-3.5 py-2.5 rounded-2xl text-xs max-w-[85%] whitespace-pre-wrap break-words shadow-sm font-medium ${isMe ? 'bg-blue-600 text-white rounded-tr-xs' : 'bg-neutral-800 text-neutral-100 rounded-tl-xs border border-white/5'}`}>
                          {m.content}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* 메시지 입력 하단 폼 */}
              <form onSubmit={handleSendChat} className="mt-3 flex gap-2 pt-3 border-t border-white/10">
                <input 
                  type="text" 
                  value={text} 
                  onChange={(e) => setText(e.target.value)} 
                  placeholder={t('메시지를 입력하세요...')} 
                  className="flex-1 px-3.5 py-2.5 bg-neutral-900 border border-white/10 rounded-xl text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-blue-500" 
                />
                <button 
                  type="submit" 
                  disabled={!text.trim()} 
                  className="p-2.5 bg-blue-600 text-white rounded-xl disabled:opacity-40 hover:bg-blue-500 transition-colors"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          ) : (
            <div className="space-y-3">
              {notifications.map((n) => (
                <div key={n.id} className={`p-3.5 rounded-2xl border text-xs space-y-1 ${n.is_read ? 'bg-neutral-900/60 border-white/5 text-neutral-400' : 'bg-neutral-800 border-blue-500/30 text-white shadow-md'}`}>
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-blue-400">{n.title}</span>
                  </div>
                  <p className="text-neutral-300 text-[11px] leading-relaxed">{n.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

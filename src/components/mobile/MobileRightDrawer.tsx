"use client";

import React, { useState, useEffect, useRef } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, MessageCircle, Bell, Send, CheckCheck, ShieldAlert, Sparkles, Inbox } from 'lucide-react';
import { collection, query, where, onSnapshot, orderBy, limit, doc, getDocs } from 'firebase/firestore';
import { db, auth } from '@/lib/firebase';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  type: string;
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
  const [text, setText] = useState('');
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const touchStartX = useRef<number>(0);
  const touchStartY = useRef<number>(0);

  // Right-to-Left Touch Swipe Detection (Right Edge Threshold)
  useEffect(() => {
    const handleTouchStart = (e: TouchEvent) => {
      touchStartX.current = e.touches[0].clientX;
      touchStartY.current = e.touches[0].clientY;
    };

    const handleTouchEnd = (e: TouchEvent) => {
      const touchEndX = e.changedTouches[0].clientX;
      const touchEndY = e.changedTouches[0].clientY;
      const deltaX = touchStartX.current - touchEndX;
      const deltaY = touchStartY.current - touchEndY;

      // Right-to-Left Swipe: Start from right 20% of screen & horizontal movement dominates
      if (!isOpen && touchStartX.current > window.innerWidth * 0.8) {
        if (deltaX > 50 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
          setIsOpen(true);
        }
      }
      // Left-to-Right Swipe to close
      if (isOpen && deltaX < -50 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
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

  // Body scroll lock & ESC key listener
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
      const handleEsc = (e: KeyboardEvent) => {
        if (e.key === 'Escape') setIsOpen(false);
      };
      window.addEventListener('keydown', handleEsc);
      return () => {
        document.body.style.overflow = '';
        window.removeEventListener('keydown', handleEsc);
      };
    } else {
      document.body.style.overflow = '';
    }
  }, [isOpen]);

  // Firestore Realtime Messages Subscription with Cleanup & Paging limit(20)
  useEffect(() => {
    if (!appUser?.company_code || !isOpen) return;

    const q = query(
      collection(db, "Companies", appUser.company_code, "Messenger"),
      orderBy("created_at", "desc"),
      limit(20)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const msgs = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as MessageItem)).reverse();
      setMessages(msgs);
    }, (error) => {
      console.warn("Messenger subscribe error (offline):", error);
    });

    return () => unsubscribe();
  }, [appUser?.company_code, isOpen]);

  // Firestore Realtime Notifications Subscription with Cleanup
  useEffect(() => {
    if (!appUser?.uid || !isOpen) return;

    const q = query(
      collection(db, "Users", appUser.uid, "Notifications"),
      orderBy("created_at", "desc"),
      limit(20)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const notes = snapshot.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() } as NotificationItem));
      setNotifications(notes);
      setUnreadCount(notes.filter(n => !n.is_read).length);
    }, (error) => {
      console.warn("Notifications subscribe error (offline):", error);
    });

    return () => unsubscribe();
  }, [appUser?.uid, isOpen]);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !appUser?.company_code) return;
    const content = text;
    setText("");

    try {
      const docData = {
        company_code: appUser.company_code,
        sender_uid: appUser.uid,
        sender_name: appUser.user_name || "사용자",
        chatId: "global",
        content: content.trim()
      };
      
      const token = await auth.currentUser?.getIdToken();
      await fetch("/api/collaboration/messenger/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ docData })
      });
    } catch (e) {
      console.error(e);
    }
  };

  if (!appUser) return null;

  return (
    <>
      {/* Trigger handle bar on right edge for easy touch discoverability */}
      <div 
        onClick={() => setIsOpen(true)}
        className="fixed right-0 top-1/2 -translate-y-1/2 z-30 w-3 h-16 bg-blue-600/80 backdrop-blur-md rounded-l-full shadow-lg flex items-center justify-center cursor-pointer md:hidden active:scale-95 transition-all"
        title="슬라이드 드로어 열기"
      >
        <div className="w-1 h-6 bg-white/70 rounded-full" />
      </div>

      {/* Slide Drawer Backdrop */}
      {isOpen && (
        <div 
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 transition-opacity duration-300 md:hidden"
        />
      )}

      {/* Right-to-Left Slide Drawer Panel */}
      <div className={`fixed top-0 right-0 bottom-0 z-50 w-[85vw] max-w-sm bg-[#121318] text-white shadow-2xl flex flex-col transition-transform duration-300 ease-out md:hidden ${isOpen ? 'translate-x-0' : 'translate-x-full'}`}>
        
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-black/40">
          <div className="flex items-center gap-1 p-1 bg-white/5 rounded-xl border border-white/10">
            <button
              onClick={() => setActiveTab('chat')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${activeTab === 'chat' ? 'bg-blue-600 text-white shadow-md' : 'text-neutral-400 hover:text-white'}`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {t('사내톡')}
            </button>
            <button
              onClick={() => setActiveTab('notifications')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all relative ${activeTab === 'notifications' ? 'bg-blue-600 text-white shadow-md' : 'text-neutral-400 hover:text-white'}`}
            >
              <Bell className="w-3.5 h-3.5" />
              {t('알림')}
              {unreadCount > 0 && (
                <span className="w-2 h-2 bg-red-500 rounded-full" />
              )}
            </button>
          </div>

          <button 
            onClick={() => setIsOpen(false)}
            className="p-2 text-neutral-400 hover:text-white rounded-full hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {activeTab === 'chat' ? (
            <div className="flex flex-col h-full justify-between">
              <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                {messages.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-48 text-center text-neutral-500">
                    <MessageCircle className="w-10 h-10 mb-2 opacity-40" />
                    <p className="text-xs">{t('아직 사내톡 메시지가 없습니다.')}</p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMe = msg.sender_uid === appUser.uid;
                    return (
                      <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                        {!isMe && <span className="text-[10px] text-neutral-400 mb-1 ml-1">{msg.sender_name}</span>}
                        <div className={`px-3.5 py-2.5 rounded-2xl text-xs max-w-[80%] break-words shadow-sm ${isMe ? 'bg-blue-600 text-white rounded-tr-xs' : 'bg-neutral-800 text-neutral-100 rounded-tl-xs border border-white/5'}`}>
                          {msg.content}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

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
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-48 text-center text-neutral-500">
                  <Inbox className="w-10 h-10 mb-2 opacity-40" />
                  <p className="text-xs">{t('새로운 알림이 없습니다.')}</p>
                </div>
              ) : (
                notifications.map((note) => (
                  <div key={note.id} className={`p-3.5 rounded-2xl border text-xs space-y-1 transition-all ${note.is_read ? 'bg-neutral-900/60 border-white/5 text-neutral-400' : 'bg-neutral-800 border-blue-500/30 text-white shadow-md'}`}>
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-blue-400">{note.title}</span>
                      <span className="text-[10px] text-neutral-500">
                        {note.created_at?.toDate ? new Date(note.created_at.toDate()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                    <p className="text-neutral-300 text-[11px] leading-relaxed">{note.body}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>

      </div>
    </>
  );
}

"use client";

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ChevronLeft, Bell, CheckCheck, Inbox, ShieldAlert, Sparkles, Filter } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { collection, query, orderBy, limit, onSnapshot, doc, updateDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';

interface NotificationItem {
  id: string;
  title: string;
  body: string;
  type?: string;
  created_at: any;
  is_read: boolean;
}

export default function MobileNotificationsContent() {
  const { t } = useLanguage();
  const router = useRouter();
  const { appUser } = useAuth();
  
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (!appUser?.uid) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, "Users", appUser.uid, "Notifications"),
      orderBy("created_at", "desc"),
      limit(20)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const notes = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      } as NotificationItem));
      setNotifications(notes);
      setLoading(false);
    }, (error) => {
      console.warn("Notifications fetch error (offline):", error);
      setLoading(false);
    });

    return () => unsubscribe();
  }, [appUser?.uid]);

  const markAllAsRead = async () => {
    if (!appUser?.uid) return;
    try {
      const unread = notifications.filter(n => !n.is_read);
      await Promise.all(
        unread.map(n => updateDoc(doc(db, "Users", appUser.uid, "Notifications", n.id), { is_read: true }))
      );
    } catch (e) {
      console.error(e);
    }
  };

  const filtered = filterType === 'unread' ? notifications.filter(n => !n.is_read) : notifications;

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 font-jakarta pb-24">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-[#F8F9FB]/90 dark:bg-[#090A0F]/90 backdrop-blur-xl px-5 py-4 flex items-center justify-between border-b border-neutral-200/50 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <button 
            onClick={() => router.back()}
            className="p-2 -ml-2 rounded-full hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <ChevronLeft className="w-6 h-6 text-neutral-800 dark:text-neutral-200" />
          </button>
          <h1 className="text-lg font-black text-neutral-900 dark:text-white">{t('알림 센터')}</h1>
        </div>

        {notifications.some(n => !n.is_read) && (
          <button 
            onClick={markAllAsRead}
            className="flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            {t('모두 읽음')}
          </button>
        )}
      </header>

      {/* Main Container */}
      <main className="p-5 space-y-4">
        {/* Filter Bar */}
        <div className="flex gap-2 mb-2">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${filterType === 'all' ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 shadow-md' : 'bg-neutral-200/60 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'}`}
          >
            {t('전체')} ({notifications.length})
          </button>
          <button
            onClick={() => setFilterType('unread')}
            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${filterType === 'unread' ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 shadow-md' : 'bg-neutral-200/60 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400'}`}
          >
            {t('읽지 않음')} ({notifications.filter(n => !n.is_read).length})
          </button>
        </div>

        {/* Notifications List */}
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-neutral-400 text-xs">
            {t('알림을 불러오는 중...')}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <div className="w-14 h-14 bg-neutral-200/50 dark:bg-neutral-800 rounded-full flex items-center justify-center mb-3">
              <Inbox className="w-7 h-7 text-neutral-400" />
            </div>
            <h2 className="text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-1">{t('새로운 알림이 없습니다')}</h2>
            <p className="text-xs text-neutral-400 max-w-xs">{t('시스템 주요 알림 및 수주/결제 상태 변경 알림이 이곳에 표시됩니다.')}</p>
          </div>
        ) : (
          <div className="space-y-3">
            {filtered.map((item) => (
              <div 
                key={item.id} 
                className={`p-4 rounded-2xl border transition-all ${item.is_read ? 'bg-white dark:bg-neutral-900/60 border-neutral-200/60 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400' : 'bg-white dark:bg-neutral-900 border-blue-500/40 shadow-sm text-neutral-900 dark:text-white'}`}
              >
                <div className="flex justify-between items-start mb-1.5">
                  <span className="font-bold text-sm text-blue-600 dark:text-blue-400">{item.title}</span>
                  <span className="text-[10px] text-neutral-400">
                    {item.created_at?.toDate ? new Date(item.created_at.toDate()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                  </span>
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}

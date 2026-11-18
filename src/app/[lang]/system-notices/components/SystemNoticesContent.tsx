'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Megaphone } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { v2AuthFetch } from '@/lib/v2/authFetch';

interface SystemNotice {
  id: string;
  title: string;
  content: string;
  is_active: boolean;
  is_urgent: boolean;
  created_at: any;
}

export default function SystemNoticesContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [notices, setNotices] = useState<SystemNotice[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const companyId = appUser?.company_code || '';

  const fetchNotices = useCallback(async () => {
    try {
      setIsLoading(true);
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (companyId) {
        headers['x-company-id'] = companyId;
      }

      const res = await v2AuthFetch('/api/v2/operations/notices', { headers });
      if (!res.ok) throw new Error('FETCH_NOTICES_FAILED');
      const data = await res.json();
      const rawList = Array.isArray(data.notices) ? data.notices : [];
      const mapped: SystemNotice[] = rawList.map((noticeItem: any) => ({
        id: noticeItem.id,
        title: noticeItem.title,
        content: noticeItem.body || noticeItem.content || '',
        is_active: noticeItem.status ? noticeItem.status === 'ACTIVE' : true,
        is_urgent:
          noticeItem.severity === 'CRITICAL' ||
          noticeItem.severity === 'WARN' ||
          Boolean(noticeItem.is_urgent),
        created_at: noticeItem.starts_at || noticeItem.created_at || new Date().toISOString(),
      }));
      setNotices(mapped);
    } catch (error) {
      console.error('Failed to fetch system notices:', error);
    } finally {
      setIsLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    fetchNotices();
  }, [fetchNotices]);

  const formatDate = (timestamp: any) => {
    if (!timestamp) return '';
    const d = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
    if (isNaN(d.getTime())) return '';
    return (
      d.toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) +
      ' ' +
      d.toLocaleTimeString('ko-KR', {
        timeZone: 'Asia/Seoul',
        hour: '2-digit',
        minute: '2-digit',
      })
    );
  };

  return (
    <main className="w-full max-w-[75%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <Megaphone className="w-8 h-8 text-blue-600 shrink-0" />
            <h1 className="text-3xl font-bold bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
              {t('시스템 공지사항')}
            </h1>
          </div>
          <p className="text-neutral-500 mt-2 font-medium">{t('코빌원(COBIL-ONE) 시스템의 주요 업데이트 및 점검 안내를 확인하세요.')}</p>
        </div>
      </header>

      <div className="space-y-4">
        {isLoading ? (
          <div className="p-8 text-center text-neutral-500 animate-pulse">{t('공지사항을 불러오는 중입니다...')}</div>
        ) : notices.length === 0 ? (
          <div className="p-12 text-center bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl text-neutral-500">
            {t('현재 등록된 시스템 공지사항이 없습니다.')}</div>
        ) : (
          notices.map((notice) => (
            <div 
              key={notice.id} 
              className={`bg-white dark:bg-neutral-900 border ${notice.is_urgent ? 'border-red-300 dark:border-red-900/50' : 'border-neutral-200 dark:border-neutral-800'} rounded-2xl overflow-hidden shadow-sm`}
            >
              <div className={`px-6 py-4 border-b ${notice.is_urgent ? 'bg-red-50 dark:bg-red-900/20 border-red-100 dark:border-red-900/30' : 'bg-neutral-50 dark:bg-neutral-800/50 border-neutral-100 dark:border-neutral-800'}`}>
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    {notice.is_urgent && (
                      <span className="px-2 py-0.5 text-xs font-bold bg-red-500 text-white rounded-md">{t('긴급')}</span>
                    )}
                    {notice.title}
                  </h2>
                  <span className="text-sm text-neutral-500 whitespace-nowrap">{formatDate(notice.created_at)}</span>
                </div>
              </div>
              <div className="p-6 text-neutral-700 dark:text-neutral-300 whitespace-pre-wrap leading-relaxed">
                {notice.content}
              </div>
            </div>
          ))
        )}
      </div>
    </main>
  );
}

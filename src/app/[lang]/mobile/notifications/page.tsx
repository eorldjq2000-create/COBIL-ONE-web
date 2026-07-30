"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ChevronLeft, BellOff } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function NotificationsPlaceholder() {
  const { t } = useLanguage();
  const router = useRouter();

  return (
    <div className="min-h-screen bg-[#F8F9FB] text-neutral-900 font-jakarta">
      {/* Top Bar */}
      <header className="sticky top-0 z-40 bg-[#F8F9FB]/80 backdrop-blur-xl px-5 py-4 flex items-center border-b border-neutral-200/50">
        <button 
          onClick={() => router.back()}
          className="p-2 -ml-2 rounded-full hover:bg-neutral-100 transition-colors"
        >
          <ChevronLeft className="w-6 h-6 text-neutral-800" />
        </button>
        <h1 className="text-lg font-bold text-neutral-900 ml-2">{t('알림')}</h1>
      </header>

      <main className="p-5 h-[calc(100vh-80px)] flex flex-col items-center justify-center text-center">
        <div className="w-16 h-16 bg-neutral-100 rounded-full flex items-center justify-center mb-4">
          <BellOff className="w-8 h-8 text-neutral-400" />
        </div>
        <h2 className="text-lg font-bold text-neutral-800 mb-2">{t('알림 기능이 준비 중입니다')}</h2>
        <p className="text-sm text-neutral-500">
          {t('보다 나은 서비스 제공을 위해 업데이트를 준비하고 있습니다.')}
        </p>
      </main>
    </div>
  );
}

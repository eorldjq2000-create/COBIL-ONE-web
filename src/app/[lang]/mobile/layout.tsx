"use client";

import React from 'react';
import MobilePillTabBar from '@/components/mobile/MobilePillTabBar';
import { useLanguage } from '@/contexts/LanguageContext';

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage(); // Required by rule: 신규 UI 다국어 자동 적용

  return (
    <div className="flex flex-col h-screen bg-[#030304] text-[#e1e2ec] font-sans overflow-hidden">
      {/* 
        This is the main mobile layout wrapper. 
        It has a deep-abyss background (#030304) and cinematic dark mode aesthetics.
      */}
      <main className="flex-1 overflow-y-auto pb-28 relative">
        {children}
      </main>

      {/* Fixed Bottom Tab Bar */}
      <MobilePillTabBar />
    </div>
  );
}

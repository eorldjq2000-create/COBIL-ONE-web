"use client";

import React from 'react';
import MobilePillTabBar from '@/components/mobile/MobilePillTabBar';
import MobileRightDrawer from '@/components/mobile/MobileRightDrawer';
import { useLanguage } from '@/contexts/LanguageContext';

export default function MobileLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col h-screen bg-[#030304] text-[#e1e2ec] font-sans overflow-hidden">
      <main className="flex-1 overflow-y-auto pb-28 relative">
        {children}
      </main>

      {/* Right-to-Left Swipe Drawer (Messenger + Notifications) */}
      <MobileRightDrawer />

      {/* Fixed Bottom Tab Bar */}
      <MobilePillTabBar />
    </div>
  );
}

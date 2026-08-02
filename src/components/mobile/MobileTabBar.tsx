"use client";

import React from 'react';
import Link from 'next/link';
import { useNormalizedPathname } from '@/hooks/useNormalizedPathname';
import { useLanguage } from '@/contexts/LanguageContext';
import { Home, Search, Bell, Settings } from 'lucide-react';

export default function MobileTabBar() {
  const pathname = useNormalizedPathname();
  const { t } = useLanguage();

  const tabs = [
    { name: 'Home', label: t('홈'), icon: Home, href: '/mobile/dashboard' },
    { name: 'Search', label: t('검색'), icon: Search, href: '/mobile/search' },
    { name: 'Alerts', label: t('알림'), icon: Bell, href: '/mobile/alerts' },
    { name: 'Settings', label: t('설정'), icon: Settings, href: '/mobile/settings' },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 h-20 bg-black/60 backdrop-blur-xl border-t border-white/10 flex items-center justify-around px-4 z-50 pb-safe">
      {tabs.map((tab) => {
        const isActive = pathname.startsWith(tab.href);
        const Icon = tab.icon;

        return (
          <Link 
            key={tab.name} 
            href={tab.href}
            className={`flex flex-col items-center justify-center w-full h-full space-y-1 transition-colors duration-200 ${
              isActive ? 'text-blue-400' : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <Icon size={24} strokeWidth={isActive ? 2.5 : 2} />
            <span className="text-[10px] font-medium font-geist">{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

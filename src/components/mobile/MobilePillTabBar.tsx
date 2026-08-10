"use client";

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useNormalizedPathname } from '@/hooks/useNormalizedPathname';
import { useLanguage } from '@/contexts/LanguageContext';
import { Home, Search, Bell, Settings } from 'lucide-react';
import { useParams } from 'next/navigation';

export default function MobilePillTabBar() {
  const pathname = useNormalizedPathname();
  const { t } = useLanguage();
  const params = useParams();
  const lang = params?.lang || 'ko';
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  useEffect(() => {
    const handleDrawerState = (e: CustomEvent) => {
      setIsDrawerOpen(e.detail?.open ?? document.body.classList.contains('drawer-open'));
    };
    window.addEventListener('mobile_drawer_state', handleDrawerState as EventListener);
    return () => window.removeEventListener('mobile_drawer_state', handleDrawerState as EventListener);
  }, []);

  const tabs = [
    { name: 'Home', label: t('홈'), icon: Home, href: `/${lang}/mobile/dashboard`, normalizedHref: '/mobile/dashboard' },
    { name: 'Search', label: t('검색'), icon: Search, href: `/${lang}/mobile/search`, normalizedHref: '/mobile/search' },
    { name: 'Alerts', label: t('알림'), icon: Bell, href: `/${lang}/mobile/notifications`, normalizedHref: '/mobile/notifications' },
    { name: 'Settings', label: t('설정'), icon: Settings, href: `/${lang}/mobile/settings`, normalizedHref: '/mobile/settings' },
  ];

  return (
    <div 
      aria-hidden={isDrawerOpen}
      className={`fixed bottom-0 left-0 right-0 flex justify-center z-40 px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-4 transition-all duration-300 ${isDrawerOpen ? 'pointer-events-none opacity-0 translate-y-10' : 'pointer-events-auto opacity-100 translate-y-0'}`}
    >
      <nav className="flex items-center justify-around w-full max-w-sm bg-white/80 dark:bg-neutral-900/80 backdrop-blur-3xl border border-white/60 dark:border-neutral-800 shadow-[0_8px_40px_rgb(0,0,0,0.08)] rounded-full px-2 py-2">
        {tabs.map((tab) => {
          // ERP 서브 라우트(/finance, /hr, /sales, /production, /warehouse) 접근 시에도 Home 탭을 Active 상태로 연동
          const isErpSubRoute = ['/finance', '/hr', '/sales', '/production', '/warehouse'].some(path => pathname.startsWith(path));
          const isActive = pathname === tab.normalizedHref || 
            (tab.normalizedHref !== '/mobile' && pathname.startsWith(tab.normalizedHref)) ||
            (tab.name === 'Home' && isErpSubRoute);
          const Icon = tab.icon;

          return (
            <Link 
              key={tab.name} 
              href={tab.href} 
              tabIndex={isDrawerOpen ? -1 : 0}
              className={`flex flex-col items-center justify-center w-14 h-14 rounded-full transition-all relative ${isActive ? 'bg-neutral-900 dark:bg-white text-white dark:text-black shadow-md' : 'text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'}`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span className="text-[9px] font-bold">{tab.label}</span>
              {tab.name === 'Alerts' && (
                <span className="absolute top-3 right-4 w-2 h-2 bg-red-500 rounded-full border border-white" />
              )}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

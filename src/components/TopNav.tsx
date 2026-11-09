"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { useNormalizedPathname } from '@/hooks/useNormalizedPathname';
import { useSearchParams } from 'next/navigation';
import { Search, Command, ChevronRight, Menu } from 'lucide-react';
import ThemeSegmentToggle from './topnav/ThemeSegmentToggle';
import LanguageSwitcher from './topnav/LanguageSwitcher';
import { getBreadcrumb } from './topnav/topNavBreadcrumb';
import { useLanguage } from '@/contexts/LanguageContext';
import { getBrand } from '../config/brand';

interface TopNavProps {
  onOpenSearch?: () => void;
  isSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
}

function TopNavInner({ onOpenSearch, isSidebarOpen = true, onToggleSidebar }: TopNavProps) {
  const pathname = useNormalizedPathname();
  const searchParams = useSearchParams();
  const activeTab = searchParams?.get('tab') || null;

  const [isMac, setIsMac] = useState(false);
  const { t } = useLanguage();
  const brand = getBrand();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsMac(/Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    }
  }, []);

  const safeT = (key: string, fallback: string) => {
    const val = t(key);
    if (!val || val.includes('.') || val === key) return fallback;
    return val;
  };


  const rawBreadcrumbs = getBreadcrumb(pathname, activeTab, safeT);
  const breadcrumbs = rawBreadcrumbs.map((b) => {
    // Dynamic ID / UUID sanitization: if breadcrumb looks like a raw ID or UUID, replace with human-readable detail text
    if (/^[0-9a-fA-F-]{12,}$/.test(b) || /^[A-Z0-9_]{10,}$/.test(b)) {
      return safeT('common.detailView', '상세 보기');
    }
    return b;
  });

  const triggerSearchModal = () => {
    if (onOpenSearch) {
      onOpenSearch();
    } else {
      window.dispatchEvent(new Event('open-command-palette'));
    }
  };

  return (
    <header className="w-full h-14 md:h-16 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md border-b border-gray-200 dark:border-neutral-800 px-3 md:px-6 flex items-center justify-between gap-2 md:gap-4 sticky top-0 z-30 shrink-0 shadow-sm transition-all duration-300">
      {/* Left: Mobile Hamburger + Brand & Breadcrumbs */}
      <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 font-semibold overflow-hidden transition-all duration-300 min-w-0">
        {/* Mobile Hamburger Toggle Button */}
        {onToggleSidebar && (
          <button
            onClick={onToggleSidebar}
            type="button"
            className="md:hidden p-1.5 -ml-1 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition shrink-0"
            aria-label={t('메뉴 열기')}
          >
            <Menu className="w-5 h-5" />
          </button>
        )}

        {/* Mobile Brand Name or Desktop Dynamic Padding */}
        <span className="md:hidden font-bold bg-gradient-to-br from-blue-600 to-blue-400 bg-clip-text text-transparent text-sm shrink-0">
          {t(brand.nameKo)}
        </span>
        <span className="md:hidden text-neutral-300 dark:text-neutral-700 shrink-0">|</span>

        <div className={`flex items-center gap-1.5 overflow-hidden truncate ${!isSidebarOpen ? 'md:pl-14' : 'md:pl-0'}`}>
          <span className="font-bold text-xs sm:text-sm md:text-base text-gray-900 dark:text-white truncate">{breadcrumbs[0]}</span>
          <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
          <span className="text-xs sm:text-sm text-gray-600 dark:text-gray-300 truncate">{breadcrumbs[1]}</span>
        </div>
      </div>

      {/* Right: Controls (Cmd+K Search, Theme, Language) */}
      <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
        {/* Global Cmd+K / Ctrl+K Search trigger button */}
        <button
          onClick={triggerSearchModal}
          className="flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-600 dark:text-gray-300 rounded-xl text-xs sm:text-sm transition border border-gray-200 dark:border-neutral-700 font-medium"
        >
          <Search className="w-4 h-4 text-gray-400" />
          <span className="hidden sm:inline">{t('nav.searchPlaceholder') || "전역 기능/메뉴 검색"}</span>
          <span className="hidden md:flex items-center gap-0.5 px-2 py-0.5 rounded bg-white dark:bg-neutral-900 text-xs font-bold text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-neutral-800">
            {isMac ? (
              <>
                <Command className="w-3 h-3" /> K
              </>
            ) : (
              'Ctrl + K'
            )}
          </span>
        </button>

        {/* Theme Segment Toggle */}
        <ThemeSegmentToggle />

        {/* Language Switcher */}
        <LanguageSwitcher />

      </div>
    </header>
  );
}

function TopNavFallback() {
  const { t } = useLanguage();
  return (
    <header className="w-full h-14 md:h-16 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md border-b border-gray-200 dark:border-neutral-800 px-4 md:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0 shadow-sm">
      <div className="pl-4 md:pl-14 text-sm text-gray-400 font-semibold animate-pulse">{t("로딩 중...")}</div>
    </header>
  );
}

export default function TopNav(props: TopNavProps) {
  return (
    <Suspense fallback={<TopNavFallback />}>
      <TopNavInner {...props} />
    </Suspense>
  );
}

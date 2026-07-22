"use client";

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Search, Command, ChevronRight } from 'lucide-react';
import ThemeSegmentToggle from './topnav/ThemeSegmentToggle';
import LanguageSwitcher from './topnav/LanguageSwitcher';
import GoogleDesignSwitch from './common/GoogleDesignSwitch';
import { useLanguage } from '@/contexts/LanguageContext';

interface TopNavProps {
  onOpenSearch?: () => void;
  isSidebarOpen?: boolean;
}

export default function TopNav({ onOpenSearch, isSidebarOpen = true }: TopNavProps) {
  const pathname = usePathname();
  const [isMac, setIsMac] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsMac(/Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    }
  }, []);

  const getBreadcrumb = (path: string) => {
    if (path.startsWith('/scm')) return [t('mod.scm'), t('sub.scm.dashboard')];
    if (path.startsWith('/orders/estimates')) return [t('mod.scm'), t('sub.scm.estimates')];
    if (path.startsWith('/orders/inbound')) return [t('mod.scm'), t('sub.scm.inbound')];
    if (path.startsWith('/orders/shipments')) return [t('mod.scm'), t('sub.scm.shipments')];
    if (path.startsWith('/orders/returns')) return [t('mod.scm'), t('sub.scm.returns')];
    if (path.startsWith('/orders/inventory-audit')) return [t('mod.scm'), t('sub.scm.audit')];
    if (path.startsWith('/orders/quality-claims')) return [t('mod.scm'), t('sub.scm.claims')];
    if (path.startsWith('/orders')) return [t('mod.scm'), t('sub.scm.dashboard')];
    if (path.startsWith('/sales')) return [t('mod.sales'), t('sub.sales.orders')];
    if (path.startsWith('/production')) return [t('mod.production'), t('sub.production.dashboard')];
    if (path.startsWith('/hr')) return [t('mod.hr'), t('sub.hr.dashboard')];
    if (path.startsWith('/finance')) return [t('mod.finance'), t('sub.finance.dashboard')];
    if (path.startsWith('/approval')) return [t('mod.approval'), t('sub.approval.dashboard')];
    if (path.startsWith('/warehouse')) return [t('mod.warehouse'), t('sub.warehouse.dashboard')];
    if (path.startsWith('/billing')) return [t('nav.billing'), t('nav.billing')];
    return ['COBIL ERP', t('nav.dashboard')];
  };

  const breadcrumbs = getBreadcrumb(pathname);

  const triggerSearchModal = () => {
    if (onOpenSearch) {
      onOpenSearch();
    } else {
      const event = new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true });
      document.dispatchEvent(event);
    }
  };

  return (
    <header className="w-full h-14 md:h-16 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md border-b border-gray-200 dark:border-neutral-800 px-4 md:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0 shadow-sm transition-all duration-300">
      {/* Left: Breadcrumbs (햄버거 버튼과 겹침 방지 pl-14 반응형 패딩 적용) */}
      <div className={`flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 font-semibold overflow-hidden transition-all duration-300 pl-14 ${!isSidebarOpen ? 'md:pl-14' : 'md:pl-0'}`}>
        <span className="font-bold text-base text-gray-900 dark:text-white truncate">{breadcrumbs[0]}</span>
        <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
        <span className="text-gray-600 dark:text-gray-300 truncate">{breadcrumbs[1]}</span>
      </div>

      {/* Right: Controls (Cmd+K Search, Theme, Language) */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Global Cmd+K / Ctrl+K Search trigger button */}
        <button
          onClick={triggerSearchModal}
          className="flex items-center gap-2 px-3.5 py-2 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-600 dark:text-gray-300 rounded-xl text-sm transition border border-gray-200 dark:border-neutral-700 font-medium"
        >
          <Search className="w-4 h-4 text-gray-400" />
          <span className="hidden sm:inline">{t('nav.searchPlaceholder') || "전역 기능/메뉴 검색"}</span>
          <span className="flex items-center gap-0.5 px-2 py-0.5 rounded bg-white dark:bg-neutral-900 text-xs font-bold text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-neutral-800">
            {isMac ? (
              <>
                <Command className="w-3 h-3" /> K
              </>
            ) : (
              'Ctrl + K'
            )}
          </span>
        </button>

        {/* Google Design Mode Switcher */}
        <GoogleDesignSwitch />

        {/* Theme Segment Switcher */}
        <ThemeSegmentToggle />

        {/* Language Switcher */}
        <LanguageSwitcher />
      </div>
    </header>
  );
}

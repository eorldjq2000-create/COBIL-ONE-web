"use client";

import React, { useState, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { Search, Command, ChevronRight } from 'lucide-react';
import ThemeSegmentToggle from './topnav/ThemeSegmentToggle';
import LanguageSwitcher from './topnav/LanguageSwitcher';

interface TopNavProps {
  onOpenSearch?: () => void;
}

export default function TopNav({ onOpenSearch }: TopNavProps) {
  const pathname = usePathname();
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsMac(/Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    }
  }, []);

  const getBreadcrumb = (path: string) => {
    if (path.startsWith('/scm')) return ['스마트 SCM & 물류', '통합 대시보드'];
    if (path.startsWith('/sales')) return ['영업 & 구매 사이클', '주문/수금 관리'];
    if (path.startsWith('/production')) return ['생산 & 다단계 BOM', '생산 공정 컨트롤'];
    if (path.startsWith('/hr')) return ['인사 & 급여 관리', '임직원 근태/급여'];
    if (path.startsWith('/finance')) return ['스마트 회계 & 자금', '전표 및 장부'];
    if (path.startsWith('/approval')) return ['전자결재 & 통제', '기안/승인 문서함'];
    if (path.startsWith('/warehouse')) return ['창고 & 재고 현황', '자재 입출고'];
    if (path.startsWith('/billing')) return ['구독 & 결제 관리', 'B2B 요금제'];
    return ['코빌원 ERP', '메인 대시보드'];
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
    <header className="w-full h-14 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border-b border-gray-200 dark:border-neutral-800 px-4 md:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0">
      {/* Left: Breadcrumbs */}
      <div className="flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400 font-medium overflow-hidden">
        <span className="font-bold text-gray-900 dark:text-white truncate">{breadcrumbs[0]}</span>
        <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
        <span className="text-gray-600 dark:text-gray-300 truncate">{breadcrumbs[1]}</span>
      </div>

      {/* Right: Controls (Cmd+K Search, Theme, Language) */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Global Cmd+K / Ctrl+K Search trigger button */}
        <button
          onClick={triggerSearchModal}
          className="flex items-center gap-2 px-3 py-1.5 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-500 dark:text-gray-300 rounded-xl text-xs transition border border-gray-200 dark:border-neutral-700"
        >
          <Search className="w-3.5 h-3.5 text-gray-400" />
          <span className="hidden sm:inline">전역 기능/메뉴 검색</span>
          <span className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white dark:bg-neutral-900 text-[10px] font-bold text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-neutral-800">
            {isMac ? (
              <>
                <Command className="w-2.5 h-2.5" /> K
              </>
            ) : (
              'Ctrl + K'
            )}
          </span>
        </button>

        {/* Theme Segment Switcher */}
        <ThemeSegmentToggle />

        {/* Language Switcher */}
        <LanguageSwitcher />
      </div>
    </header>
  );
}

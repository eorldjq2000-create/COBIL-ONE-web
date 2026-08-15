"use client"

import { usePathname } from "next/navigation"
import Sidebar from "./Sidebar"
import { useState, useEffect } from "react"
import NoticeBanner from "./NoticeBanner"
import SyncCenterBanner from "./common/SyncCenterBanner"
import LimitWarningBanner from "./LimitWarningBanner"
import MessengerWidget from "./MessengerWidget"
import Footer from "./Footer"
import CommandPalette from "./CommandPalette"
import MobileSwipeDrawer from "./common/MobileSwipeDrawer"
import { useCompanyLimitCheck } from "@/hooks/useCompanyLimitCheck"
import TopNav from "./TopNav"
import { useLanguage } from "@/contexts/LanguageContext"
import ModuleAccessGuard from "./common/ModuleAccessGuard"
import PwaInstallPrompt from "./PwaInstallPrompt"
import BlockedScreen from "./layout/BlockedScreen"
import { useSidebarSwipe } from "./layout/useSidebarSwipe"

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const { t } = useLanguage()
  const pathname = usePathname()
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  useEffect(() => {
    // 기본적으로 데스크탑에서는 열려있고, 모바일에서는 닫혀있도록 설정
    if (window.innerWidth >= 768) {
      setIsSidebarOpen(true)
    }
    // 페이지 이동 시 body 스크롤 잠금 버그(SnapScrollContainer/모달 등) 강제 해제
    document.body.style.overflow = ''
  }, [pathname])

  // i18n 대응: /ko, /en 등의 언어 접두사를 제거하여 라우트 체크
  const cleanPath = pathname.replace(/^\/[a-zA-Z]{2}(\/|$)/, '/')

  // Don't show sidebar on auth pages or public pages
  const isAuthPage =
    cleanPath.startsWith("/login") ||
    cleanPath.startsWith("/register") ||
    cleanPath.startsWith("/join-company") ||
    cleanPath.startsWith("/forgot-password") ||
    cleanPath.startsWith("/verify-email")
  const isPublicRoute =
    cleanPath === "/" ||
    cleanPath === "/terms" ||
    cleanPath === "/privacy" ||
    cleanPath === "/refund" ||
    cleanPath === "/pricing" ||
    cleanPath === "/hero-test" ||
    cleanPath.startsWith("/apply")
  const isMobileAppRoute = cleanPath.startsWith("/mobile")

  const isNoSidebarPage = isAuthPage || isPublicRoute || isMobileAppRoute
  const { isBlocked, blockReason } = useCompanyLimitCheck(isAuthPage)

  const { dragOffset, handleTouchStart, handleTouchMove, handleTouchEnd } = useSidebarSwipe({
    isSidebarOpen,
    setIsSidebarOpen,
    disabled: isNoSidebarPage || isBlocked,
  })

  if (isNoSidebarPage) {
    return (
      <div className={`min-h-screen bg-neutral-50 dark:bg-neutral-950 flex flex-col justify-between ${cleanPath === '/' ? 'h-screen overflow-hidden' : ''}`}>
        <main className="flex-grow h-full">{children}</main>
        {cleanPath !== '/' && !isMobileAppRoute && <Footer />}
      </div>
    )
  }

  if (isBlocked) {
    return <BlockedScreen blockReason={blockReason} />
  }

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      className="flex min-h-screen bg-neutral-50 dark:bg-neutral-950"
    >
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} dragOffset={dragOffset} />

      {/* Mobile Header for Hamburger */}
      <div className="md:hidden fixed top-0 left-0 w-full h-14 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md z-40 border-b border-neutral-200 dark:border-neutral-800 flex items-center px-4 justify-between">
        <span className="font-bold bg-gradient-to-br from-blue-600 to-blue-400 bg-clip-text text-transparent">{t('코빌원')}</span>
        <button onClick={() => setIsSidebarOpen(true)} className="p-2">
          <svg className="w-6 h-6 text-neutral-800 dark:text-neutral-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>

      {/* Desktop Hamburger (Visible when sidebar is closed) */}
      <button
        onClick={() => setIsSidebarOpen(true)}
        className={`hidden md:flex fixed top-3 left-5 z-40 p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-all duration-300 ${isSidebarOpen ? 'opacity-0 pointer-events-none -translate-x-10' : 'opacity-100 translate-x-0'}`}
      >
        <svg className="w-5 h-5 text-neutral-700 dark:text-neutral-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      {/* Main Content Area */}
      <div className={`flex-1 transition-all duration-300 min-w-0 min-h-screen flex flex-col relative z-0 ${isSidebarOpen ? 'md:ml-80' : 'md:ml-0'}`}>
        <TopNav isSidebarOpen={isSidebarOpen} />
        <div className="flex-1 flex flex-col bg-neutral-50 dark:bg-neutral-950 z-10 shadow-[0_20px_50px_rgba(0,0,0,0.3)] min-w-0">
          <div className="flex-shrink-0">
            <NoticeBanner />
            <SyncCenterBanner />
            <LimitWarningBanner />
          </div>
          <main className="flex-1 w-full max-w-[95%] mx-auto space-y-6 pt-4 md:pt-6 pb-24 pb-[calc(6rem+env(safe-area-inset-bottom))]">
            <ModuleAccessGuard>
              {children}
            </ModuleAccessGuard>
          </main>
        </div>
        {!cleanPath.match(/^\/(finance|sales|warehouse|production|collaboration|scm)/) && (
          <div id="global-footer" className="flex-shrink-0 w-full">
            <Footer />
          </div>
        )}
      </div>

      <MessengerWidget />
      <CommandPalette />
      <MobileSwipeDrawer />
      <PwaInstallPrompt />
    </div>
  )
}

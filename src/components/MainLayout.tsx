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
import { auth } from "@/lib/firebase"
import { AlertTriangle, LogOut } from "lucide-react"
import { signOut } from "firebase/auth"
import { useCompanyLimitCheck } from "@/hooks/useCompanyLimitCheck"
import TopNav from "./TopNav"
import { useLanguage } from "@/contexts/LanguageContext";
import ModuleAccessGuard from "./common/ModuleAccessGuard";
import PwaInstallPrompt from "./PwaInstallPrompt";

export default function MainLayout({ children }: { children: React.ReactNode }) {
    const { t } = useLanguage();
  const pathname = usePathname()
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  useEffect(() => {
    // 기본적으로 데스크탑에서는 열려있고, 모바일에서는 닫혀있도록 설정
    if (window.innerWidth >= 768) {
      setIsSidebarOpen(true)
    }
    // 페이지 이동 시 body 스크롤 잠금 버그(SnapScrollContainer/모달 등) 강제 해제
    document.body.style.overflow = '';
  }, [pathname])

  // i18n 대응: /ko, /en 등의 언어 접두사를 제거하여 라우트 체크
  const cleanPath = pathname.replace(/^\/[a-zA-Z]{2}(\/|$)/, '/');

  // Don't show sidebar on auth pages or public pages
  const isAuthPage = cleanPath.startsWith("/login") || cleanPath.startsWith("/register") || cleanPath.startsWith("/join-company") || cleanPath.startsWith("/forgot-password") || cleanPath.startsWith("/verify-email")
  const isPublicRoute = cleanPath === "/" || cleanPath === "/terms" || cleanPath === "/privacy" || cleanPath === "/refund" || cleanPath === "/pricing" || cleanPath === "/hero-test" || cleanPath.startsWith("/apply")
  const isMobileAppRoute = cleanPath.startsWith("/mobile")
  
  const isNoSidebarPage = isAuthPage || isPublicRoute || isMobileAppRoute
  const { isBlocked, blockReason } = useCompanyLimitCheck(isAuthPage)

  const [sensitivity, setSensitivity] = useState(60) // 기본값 60px (보통)
  const [touchStart, setTouchStart] = useState<{ x: number; y: number } | null>(null)

  // 설정 화면 감도 실시간 반영
  useEffect(() => {
    const loadSensitivity = () => {
      if (typeof window !== "undefined") {
        const saved = localStorage.getItem("swipe_sensitivity") || "medium"
        if (saved === "high") setSensitivity(30)
        else if (saved === "low") setSensitivity(100)
        else setSensitivity(60)
      }
    }
    loadSensitivity()
    window.addEventListener("swipeSensitivityChanged", loadSensitivity)
    return () => window.removeEventListener("swipeSensitivityChanged", loadSensitivity)
  }, [])

  const [dragOffset, setDragOffset] = useState<number | null>(null)

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isNoSidebarPage || isBlocked) return
    const touch = e.touches[0]
    if (touch) {
      // 닫힐 때가 아니고 사이드바가 열려있지 않은 상태에서 열기 동작은 28px 엣지존에서만 허용
      if (!isSidebarOpen && touch.clientX > 28) return
      setTouchStart({ x: touch.clientX, y: touch.clientY })
      setDragOffset(0)
    }
  }

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStart || isNoSidebarPage || isBlocked) return
    const touch = e.touches[0]
    if (!touch) return

    const diffX = touch.clientX - touchStart.x
    const diffY = touch.clientY - touchStart.y

    // 수평 이동 모멘텀이 수직 이동보다 큰 경우에만 드래그 오프셋 업데이트
    if (Math.abs(diffX) > Math.abs(diffY)) {
      if (!isSidebarOpen) {
        // 닫힌 상태에서 열기: 0 ~ 320 (320px = 80rem/sidebar width)
        const offset = Math.max(0, Math.min(320, diffX))
        setDragOffset(offset)
      } else {
        // 열린 상태에서 닫기: -320 ~ 0
        const offset = Math.max(-320, Math.min(0, diffX))
        setDragOffset(offset)
      }
    }
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart || isNoSidebarPage || isBlocked) return
    const touch = e.changedTouches[0]
    if (touch && dragOffset !== null) {
      const diffX = touch.clientX - touchStart.x
      const diffY = touch.clientY - touchStart.y

      if (Math.abs(diffX) > Math.abs(diffY) && Math.abs(diffX) > sensitivity) {
        if (diffX > 0 && !isSidebarOpen) {
          setIsSidebarOpen(true)
        } else if (diffX < 0 && isSidebarOpen) {
          setIsSidebarOpen(false)
        }
      }
    }
    setTouchStart(null)
    setDragOffset(null)
  }

  if (isNoSidebarPage) {
    return (
      <div className={`min-h-screen bg-neutral-50 dark:bg-neutral-950 flex flex-col justify-between ${cleanPath === '/' ? 'h-screen overflow-hidden' : ''}`}>
        <main className="flex-grow h-full">{children}</main>
        {cleanPath !== '/' && !isMobileAppRoute && <Footer />}
      </div>
    )
  }

  if (isBlocked) {
    return (
      <div className="min-h-screen bg-neutral-900 text-white flex items-center justify-center p-4">
        <div className="bg-neutral-800 border border-neutral-700 rounded-2xl p-8 max-w-md w-full text-center space-y-4">
          <div className="w-16 h-16 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center mx-auto">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h2 className="text-xl font-bold">{t('서비스 이용이 일시 정지되었습니다')}</h2>
          <p className="text-sm text-neutral-400 leading-relaxed">
            {blockReason || "기업 라이선스가 만료되었거나 인원 한도를 초과하였습니다. 관리자에게 문의하거나 요금제를 변경해주세요."}
          </p>
          <button 
            onClick={async () => {
              try {
                const token = localStorage.getItem('cobil_fcm_token');
                if (token && auth.currentUser) {
                  const { deleteDoc, doc } = await import("firebase/firestore");
                  const { db } = await import("@/lib/firebase");
                  await deleteDoc(doc(db, "Users", auth.currentUser.uid, "fcmTokens", token));
                  localStorage.removeItem('cobil_fcm_token');
                }
              } catch (e) {
                console.error("Token cleansing failed:", e);
              }
              await signOut(auth)
              window.location.href = "/"
            }}
            className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-5 h-5" />
            {t('로그아웃')}</button>
        </div>
      </div>
    )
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

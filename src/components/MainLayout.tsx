"use client"

import { usePathname } from "next/navigation"
import Sidebar from "./Sidebar"
import { useState, useEffect } from "react"
import NoticeBanner from "./NoticeBanner"
import LimitWarningBanner from "./LimitWarningBanner"
import MessengerWidget from "./MessengerWidget"
import Footer from "./Footer"
import CommandPalette from "./CommandPalette"
import { auth } from "@/lib/firebase"
import { AlertTriangle, LogOut } from "lucide-react"
import { signOut } from "firebase/auth"
import { useCompanyLimitCheck } from "@/hooks/useCompanyLimitCheck"

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)

  useEffect(() => {
    // 기본적으로 데스크탑에서는 열려있고, 모바일에서는 닫혀있도록 설정
    if (window.innerWidth >= 768) {
      setIsSidebarOpen(true)
    }
  }, [])

  // Don't show sidebar on auth pages or public pages
  const isAuthPage = pathname.startsWith("/login") || pathname.startsWith("/register") || pathname.startsWith("/join-company") || pathname.startsWith("/forgot-password") || pathname.startsWith("/verify-email")
  const isPublicRoute = pathname === "/" || pathname === "/terms" || pathname === "/privacy" || pathname === "/refund" || pathname === "/pricing" || pathname === "/hero-test"
  
  const isNoSidebarPage = isAuthPage || isPublicRoute
  const { isBlocked, blockReason } = useCompanyLimitCheck(isAuthPage)

  const [sensitivity, setSensitivity] = useState(80) // 기본값 80px (보통)
  const [touchStart, setTouchStart] = useState<{ x: number; y: number } | null>(null)

  // 설정 화면 감도 실시간 반영
  useEffect(() => {
    const loadSensitivity = () => {
      if (typeof window !== "undefined") {
        const saved = localStorage.getItem("swipe_sensitivity") || "medium"
        if (saved === "high") setSensitivity(40)
        else if (saved === "low") setSensitivity(120)
        else setSensitivity(80)
      }
    }
    loadSensitivity()
    window.addEventListener("swipeSensitivityChanged", loadSensitivity)
    return () => window.removeEventListener("swipeSensitivityChanged", loadSensitivity)
  }, [])

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isNoSidebarPage || isBlocked) return
    const touch = e.touches[0]
    setTouchStart({ x: touch.clientX, y: touch.clientY })
  }

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStart || isNoSidebarPage || isBlocked) return
    const touch = e.changedTouches[0]
    const diffX = touch.clientX - touchStart.x
    const diffY = touch.clientY - touchStart.y

    if (Math.abs(diffX) > Math.abs(diffY)) {
      if (isSidebarOpen) {
        if (diffX < -sensitivity) {
          setIsSidebarOpen(false)
        }
      } else {
        if (touchStart.x < 45 && diffX > sensitivity) {
          setIsSidebarOpen(true)
        }
      }
    }
    setTouchStart(null)
  }

  if (isNoSidebarPage) {
    return (
      <div className="flex flex-col min-h-screen">
        <main className="flex-grow min-h-screen">{children}</main>
        {pathname !== "/hero-test" && pathname !== "/" && <Footer />}
      </div>
    )
  }

  if (isBlocked) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-neutral-50 dark:bg-black p-4 text-center">
        <div className="bg-white dark:bg-neutral-900 p-8 rounded-3xl shadow-xl max-w-md w-full border border-neutral-200 dark:border-neutral-800">
          <div className="w-16 h-16 bg-red-100 dark:bg-red-900/30 text-red-600 rounded-full flex items-center justify-center mx-auto mb-6">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-4">접속 차단 안내</h1>
          <p className="text-neutral-600 dark:text-neutral-400 mb-8 leading-relaxed">
            {blockReason}
          </p>
          <button 
            onClick={() => {
              signOut(auth)
              window.location.href = "/"
            }}
            className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-5 h-5" />
            로그아웃
          </button>
        </div>
      </div>
    )
  }

  return (
    <div 
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="flex min-h-screen bg-neutral-50 dark:bg-neutral-950"
    >
      <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} />
      
      {/* Mobile Header for Hamburger */}
      <div className="md:hidden fixed top-0 left-0 w-full h-14 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md z-40 border-b border-neutral-200 dark:border-neutral-800 flex items-center px-4 justify-between">
        <span className="font-bold bg-gradient-to-br from-blue-600 to-blue-400 bg-clip-text text-transparent">코빌원</span>
        <button onClick={() => setIsSidebarOpen(true)} className="p-2">
          <svg className="w-6 h-6 text-neutral-800 dark:text-neutral-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>

      {/* Desktop Hamburger (Visible when sidebar is closed) */}
      <button 
        onClick={() => setIsSidebarOpen(true)}
        className={`hidden md:flex fixed top-5 left-5 z-30 p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-all duration-300 ${isSidebarOpen ? 'opacity-0 pointer-events-none -translate-x-10' : 'opacity-100 translate-x-0'}`}
      >
        <svg className="w-5 h-5 text-neutral-700 dark:text-neutral-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      {/* Main Content Area */}
      <div className={`flex-1 transition-all duration-300 w-full pt-14 md:pt-0 overflow-x-hidden min-h-screen flex flex-col relative z-0 ${isSidebarOpen ? 'md:ml-72' : 'md:ml-0'}`}>
        <div className="flex-grow flex flex-col bg-neutral-50 dark:bg-neutral-950 z-10 shadow-[0_20px_50px_rgba(0,0,0,0.3)] min-w-0">
          <NoticeBanner />
          <LimitWarningBanner />
          <main className="flex-grow min-h-screen">
            {children}
          </main>
        </div>
        <div id="global-footer" className="sticky bottom-0 -z-10 w-full">
          <Footer />
        </div>
      </div>
      
      <MessengerWidget />
      <CommandPalette />
    </div>
  )
}

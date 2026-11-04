"use client"

import { usePathname } from "next/navigation"
import Sidebar from "./Sidebar"
import { useState } from "react"
import NoticeBanner from "./NoticeBanner"
import MessengerWidget from "./MessengerWidget"
import CommandPalette from "./CommandPalette"
import { auth } from "@/lib/firebase"
import { AlertTriangle, LogOut } from "lucide-react"
import { signOut } from "firebase/auth"
import { useCompanyLimitCheck } from "@/hooks/useCompanyLimitCheck"

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)

  // Don't show sidebar on auth pages and admin pages
  const isAuthPage = pathname.startsWith("/login") || pathname.startsWith("/register") || pathname.startsWith("/join-company") || pathname.startsWith("/forgot-password") || pathname.startsWith("/verify-email")
  const isAdminPage = pathname.startsWith("/admin-x9q2m4z8v7p1b5c0w3n")
  
  const { isBlocked, blockReason } = useCompanyLimitCheck(isAuthPage, isAdminPage)

  if (isAuthPage || isAdminPage) {
    return <>{children}</>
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
            onClick={() => signOut(auth)}
            className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold rounded-xl flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-5 h-5" />
            로그아웃
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-neutral-50 dark:bg-neutral-950">
      <Sidebar isOpen={isMobileMenuOpen} onClose={() => setIsMobileMenuOpen(false)} />
      
      {/* Mobile Header for Hamburger */}
      <div className="md:hidden fixed top-0 left-0 w-full h-14 bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md z-40 border-b border-neutral-200 dark:border-neutral-800 flex items-center px-4 justify-between">
        <span className="font-bold bg-gradient-to-br from-blue-600 to-blue-400 bg-clip-text text-transparent">코빌원</span>
        <button onClick={() => setIsMobileMenuOpen(true)} className="p-2">
          {/* Hamburger icon */}
          <svg className="w-6 h-6 text-neutral-800 dark:text-neutral-200" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 md:ml-64 w-full pt-14 md:pt-0 overflow-x-hidden min-h-screen flex flex-col">
        <NoticeBanner />
        <main className="flex-1 p-6">
          {children}
        </main>
      </div>
      
      <MessengerWidget />
      <CommandPalette />
    </div>
  )
}

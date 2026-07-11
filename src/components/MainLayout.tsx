"use client"

import { usePathname } from "next/navigation"
import Sidebar from "./Sidebar"
import { useState, useEffect } from "react"
import NoticeBanner from "./NoticeBanner"
import LimitWarningBanner from "./LimitWarningBanner"
import MessengerWidget from "./MessengerWidget"
import Footer from "./Footer"
import { useAuth, RankWeight } from "@/contexts/AuthContext"
import { db, auth } from "@/lib/firebase"
import { collection, query, where, getDocs, doc, getDoc } from "firebase/firestore"
import { AlertTriangle, LogOut } from "lucide-react"
import { signOut } from "firebase/auth"

export default function MainLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)

  // Don't show sidebar on auth pages or public pages
  const isAuthPage = pathname.startsWith("/login") || pathname.startsWith("/register") || pathname.startsWith("/join-company") || pathname.startsWith("/forgot-password") || pathname.startsWith("/verify-email")
  const isPublicRoute = pathname === "/" || pathname === "/terms" || pathname === "/privacy" || pathname === "/refund" || pathname === "/pricing"
  
  const isNoSidebarPage = isAuthPage || isPublicRoute;
  const { appUser } = useAuth()
  const [isBlocked, setIsBlocked] = useState(false)
  const [blockReason, setBlockReason] = useState("")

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

    // 가로 이동이 세로 이동보다 클 경우에만 제스처 작동
    if (Math.abs(diffX) > Math.abs(diffY)) {
      if (isMobileMenuOpen) {
        // 닫기: 오른쪽 -> 왼쪽으로 스와이프
        if (diffX < -sensitivity) {
          setIsMobileMenuOpen(false)
        }
      } else {
        // 열기: 왼쪽 가장자리(45px 이내)에서 오른쪽으로 스와이프
        if (touchStart.x < 45 && diffX > sensitivity) {
          setIsMobileMenuOpen(true)
        }
      }
    }
    setTouchStart(null)
  }

  useEffect(() => {
    const checkLimit = async () => {
      if (isAuthPage || !appUser || !appUser.company_code || appUser.role === 'personal') {
        return;
      }
      
      try {
        const companyRef = doc(db, "Companies", appUser.company_code);
        const companySnap = await getDoc(companyRef);
        let maxStaff = 1;
        if (companySnap.exists()) {
          const companyData = companySnap.data();
          maxStaff = companyData.maxStaff || 1;
          if (companyData.planType === 'FREE') maxStaff = 1;
        }

        const usersQuery = query(collection(db, "Users"), where("company_code", "==", appUser.company_code));
        const usersSnap = await getDocs(usersQuery);
        
        if (usersSnap.size > maxStaff) {
          const allUsers = usersSnap.docs.map(doc => doc.data() as any);
          
          allUsers.sort((a, b) => {
            const rankA = a.rank ? RankWeight[a.rank as keyof typeof RankWeight] || 1 : 1;
            const rankB = b.rank ? RankWeight[b.rank as keyof typeof RankWeight] || 1 : 1;
            
            if (rankB !== rankA) {
              return rankB - rankA; // 내림차순 (직급 높은 순)
            }
            
            // 직급 같으면 가입일 기준 오름차순 (오래된 순)
            const timeA = a.joined_at?.toMillis ? a.joined_at.toMillis() : 0;
            const timeB = b.joined_at?.toMillis ? b.joined_at.toMillis() : 0;
            return timeA - timeB;
          });
          
          const allowedUsers = allUsers.slice(0, maxStaff);
          const isAllowed = allowedUsers.some(u => u.uid === appUser.uid);
          
          if (!isAllowed) {
            setIsBlocked(true);
            setBlockReason(`현재 회사의 이용 인원 한도(${maxStaff}명)를 초과하여, 직급 및 가입일 기준으로 하위 순위인 본 계정의 접속이 임시 차단되었습니다. 대표자에게 요금제 업그레이드 또는 직원 관리를 요청하세요.`);
          }
        }
      } catch (err) {
        console.error("Failed to check limit", err);
      }
    };
    
    checkLimit();
  }, [appUser, isAuthPage]);

  if (isNoSidebarPage) {
    return (
      <div className="flex flex-col min-h-screen">
        <main className="flex-grow min-h-screen">{children}</main>
        <Footer />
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
              signOut(auth);
              window.location.href = "/";
            }}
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
    <div 
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="flex min-h-screen bg-neutral-50 dark:bg-neutral-950"
    >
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
      <div className="flex-1 md:ml-64 w-full pt-14 md:pt-0 overflow-x-hidden min-h-screen flex flex-col relative z-0">
        <div className="flex-grow flex flex-col bg-neutral-50 dark:bg-neutral-950 z-10 shadow-[0_20px_50px_rgba(0,0,0,0.3)]">
          <NoticeBanner />
          <LimitWarningBanner />
          <main className="flex-grow min-h-screen">
            {children}
          </main>
        </div>
        <div className="sticky bottom-0 -z-10 w-full">
          <Footer />
        </div>
      </div>
      
      <MessengerWidget />
    </div>
  )
}

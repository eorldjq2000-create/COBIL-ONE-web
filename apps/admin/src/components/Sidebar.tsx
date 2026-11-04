"use client"

import { useState } from "react"
import { auth } from "@/lib/firebase"
import { signOut } from "firebase/auth"
import { useAuth } from "@/contexts/AuthContext"
import { Home, Users, Settings, LogOut, X, Building2, CreditCard, BarChart3, Megaphone, Shield, ShieldCheck, History, Sliders, Search, AlertTriangle, ChevronDown, Headphones, Coins, TrendingUp, Clock, Database, Scale, FileText, Ticket, LucideIcon } from "lucide-react"
import Link from "next/link"
import Image from "next/image"
import { usePathname } from "next/navigation"

const NavItem = ({ href, icon: Icon, label, isActive, pathname, onClose }: { href: string, icon: LucideIcon, label: string, isActive?: boolean, pathname: string, onClose: () => void }) => {
  const active = isActive ?? pathname === href
  return (
    <Link 
      href={href}
      onClick={() => onClose()}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl font-medium transition-colors ${
        active 
          ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400" 
          : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      }`}
    >
      <Icon className="w-5 h-5" />
      {label}
    </Link>
  )
}

export default function Sidebar({ isOpen, onClose }: { isOpen: boolean, onClose: () => void }) {
  const { appUser } = useAuth()
  const pathname = usePathname()
  const [isLogsOpen, setIsLogsOpen] = useState(pathname.startsWith('/admin-logs'))

  const handleLogout = async () => {
    await signOut(auth)
  }

  const openSearch = () => {
    // Dispatch Ctrl+K event to trigger CommandPalette modal
    const event = new KeyboardEvent("keydown", {
      key: "k",
      ctrlKey: true,
      bubbles: true,
    });
    window.dispatchEvent(event);
    onClose(); // Close mobile sidebar if open
  }

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/50 backdrop-blur-sm z-40 transition-opacity"
          onClick={onClose}
        />
      )}

      {/* Sidebar Container */}
      <aside className={`
        fixed top-0 left-0 h-screen w-64 bg-white dark:bg-neutral-900 border-r border-neutral-200 dark:border-neutral-800 
        flex flex-col z-50 transition-transform duration-300 ease-in-out
        ${isOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
      `}>
        {/* Mobile Header */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 shrink-0">
          <Link href="/" className="flex items-center gap-2" onClick={onClose}>
            <Image 
              src="/logo.png" 
              alt="COBIL-ADMIN" 
              width={140}
              height={64}
              className="h-16 w-auto object-contain mix-blend-multiply dark:mix-blend-screen dark:invert dark:hue-rotate-180 transition-all" 
              priority
            />
          </Link>
          <button 
            onClick={onClose}
            className="md:hidden p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
          >
            <X className="w-5 h-5 text-neutral-500" />
          </button>
        </div>

        {/* User Info & Alarm Center */}
        <div className="px-6 py-3 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50 flex justify-between items-center shrink-0">
          <div className="flex flex-col min-w-0 pr-2">
            <div className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-1 truncate">
              <Shield className="w-4 h-4 text-blue-500" />
              {appUser?.user_name || "관리자"} 님
            </div>
            <div className="text-xs text-neutral-500 truncate">시스템 관리자 (admin)</div>
          </div>
        </div>

        {/* Search Shortcut Bar */}
        <div className="px-4 pt-3 pb-1 shrink-0">
          <button 
            onClick={openSearch}
            className="w-full flex items-center justify-between px-3 py-2 bg-neutral-100/80 dark:bg-neutral-800/80 hover:bg-neutral-200/60 dark:hover:bg-neutral-800 border border-neutral-200/30 dark:border-neutral-700/30 text-neutral-400 rounded-xl transition-all text-xs"
          >
            <div className="flex items-center gap-2">
              <Search className="w-4 h-4 text-neutral-400" />
              <span>검색...</span>
            </div>
            <kbd className="px-1.5 py-0.5 border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-900 rounded text-[9px] font-semibold text-neutral-400 shrink-0">
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-4 space-y-1">
          <NavItem href="/" icon={Home} pathname={pathname} onClose={onClose} label="대시보드" isActive={pathname === "/"} />
          <NavItem href="/revenue" icon={TrendingUp} pathname={pathname} onClose={onClose} label="매출 대시보드" />
          <NavItem href="/sales" icon={BarChart3} pathname={pathname} onClose={onClose} label="매출 통계 차트" />
          
          <div className="pt-4 mt-4 border-t border-neutral-200 dark:border-neutral-800">
            <NavItem href="/companies" icon={Building2} pathname={pathname} onClose={onClose} label="고객사 관리" />
            <NavItem href="/payments" icon={CreditCard} pathname={pathname} onClose={onClose} label="결제·환불" />
            <NavItem href="/coupons" icon={Ticket} pathname={pathname} onClose={onClose} label="쿠폰 관리" />
            <NavItem href="/subscription-invoices" icon={FileText} pathname={pathname} onClose={onClose} label="구독 세금계산서" />
            <NavItem href="/usage-pricing" icon={Coins} pathname={pathname} onClose={onClose} label="사용량 요금" />
            <NavItem href="/edi-setup-fees" icon={CreditCard} pathname={pathname} onClose={onClose} label="EDI 구축비" />
            <NavItem href="/incidents" icon={AlertTriangle} pathname={pathname} onClose={onClose} label="장애 관리" />
            <NavItem href="/token-refunds" icon={Coins} pathname={pathname} onClose={onClose} label="토큰 환불" />
            <NavItem href="/subscription-refunds" icon={CreditCard} pathname={pathname} onClose={onClose} label="구독 환불" />
            <NavItem href="/users" icon={Users} pathname={pathname} onClose={onClose} label="사용자 관리" />
            {appUser?.email === 'eorldjq2000@gmail.com' && (
              <>
                <NavItem href="/admin-team" icon={Shield} pathname={pathname} onClose={onClose} label="관리팀 관리" />
                <div className="mt-2 mb-1 px-3">
                  <div className="border border-neutral-200 dark:border-neutral-800/60 rounded-xl overflow-hidden bg-neutral-50/50 dark:bg-neutral-900/30">
                    <button 
                      onClick={() => setIsLogsOpen(!isLogsOpen)}
                      className="w-full flex items-center justify-between px-3 py-2.5 text-xs font-bold text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition-colors"
                    >
                      <span className="uppercase tracking-wider">로그 관리 (Logs)</span>
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isLogsOpen ? "rotate-180" : ""}`} />
                    </button>
                    <div 
                      className={`overflow-hidden transition-all duration-300 ease-in-out ${
                        isLogsOpen ? "max-h-[200px] opacity-100" : "max-h-0 opacity-0"
                      }`}
                    >
                      <div className="p-1.5 space-y-0.5 border-t border-neutral-200/50 dark:border-neutral-800/50">
                        <NavItem href="/admin-logs" icon={History} pathname={pathname} onClose={onClose} label="활동 로그" />
                        <NavItem href="/admin-logs/errors" icon={AlertTriangle} pathname={pathname} onClose={onClose} label="고객 에러 로그" />
                      </div>
                    </div>
                  </div>
                </div>
              </>
            )}
            <NavItem href="/security" icon={ShieldCheck} pathname={pathname} onClose={onClose} label="보안(2차인증)" />
            <NavItem href="/privacy-requests" icon={Shield} pathname={pathname} onClose={onClose} label="개인정보 요구 처리함" />
            <NavItem href="/support" icon={Headphones} pathname={pathname} onClose={onClose} label="고객 문의" />
            <NavItem href="/dlq" icon={AlertTriangle} pathname={pathname} onClose={onClose} label="실패 대기열" />
            <NavItem href="/system-notices" icon={Megaphone} pathname={pathname} onClose={onClose} label="시스템 공지" />
            <NavItem href="/crons" icon={Clock} pathname={pathname} onClose={onClose} label="크론 모니터" />
            <NavItem href="/backups" icon={Database} pathname={pathname} onClose={onClose} label="백업·복구 관리" />
            <NavItem href="/statutory-rates" icon={Scale} pathname={pathname} onClose={onClose} label="법정 요율표" />
            <NavItem href="/system-api" icon={Sliders} pathname={pathname} onClose={onClose} label="시스템/API 관리" />
            <NavItem href="/settings" icon={Settings} pathname={pathname} onClose={onClose} label="설정" />
          </div>
        </nav>

        {/* Footer Actions */}
        <div className="p-4 border-t border-neutral-200 dark:border-neutral-800">
          <button 
            onClick={handleLogout}
            className="w-full flex items-center gap-3 px-4 py-3 rounded-xl font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
          >
            <LogOut className="w-5 h-5" />
            로그아웃
          </button>
        </div>
      </aside>
    </>
  )
}

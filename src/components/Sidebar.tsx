"use client"

import { auth } from "@/lib/firebase"
import { signOut } from "firebase/auth"
import { useAuth } from "@/contexts/AuthContext"
import { Home, Users, Settings, LogOut, X, Building2, CreditCard, BarChart3, Megaphone, Shield } from "lucide-react"
import Link from "next/link"
import { usePathname } from "next/navigation"

const NavItem = ({ href, icon: Icon, label, isActive, pathname, onClose }: { href: string, icon: any, label: string, isActive?: boolean, pathname: string, onClose: () => void }) => {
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

  const handleLogout = async () => {
    await signOut(auth)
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
            <img 
              src="/logo.png" 
              alt="COBIL-ADMIN" 
              className="h-16 object-contain mix-blend-multiply dark:mix-blend-screen dark:invert dark:hue-rotate-180 transition-all" 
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
        <div className="px-6 py-4 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50 flex justify-between items-center">
          <div className="flex flex-col min-w-0 pr-2">
            <div className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-1 truncate">
              <Shield className="w-4 h-4 text-blue-500" />
              {appUser?.user_name || "관리자"} 님
            </div>
            <div className="text-xs text-neutral-500 truncate">시스템 관리자 (admin)</div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 overflow-y-auto p-4 space-y-1">
          <NavItem href="/" icon={Home} pathname={pathname} onClose={onClose} label="대시보드" isActive={pathname === "/"} />
          <NavItem href="/subscriptions" icon={CreditCard} pathname={pathname} onClose={onClose} label="구독 및 결제 관리" />
          <NavItem href="/sales" icon={BarChart3} pathname={pathname} onClose={onClose} label="매출 통계 차트" />
          
          <div className="pt-4 mt-4 border-t border-neutral-200 dark:border-neutral-800">
            <NavItem href="/companies" icon={Building2} pathname={pathname} onClose={onClose} label="고객사 관리" />
            <NavItem href="/users" icon={Users} pathname={pathname} onClose={onClose} label="사용자 관리" />
            <NavItem href="/system-notices" icon={Megaphone} pathname={pathname} onClose={onClose} label="시스템 공지" />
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

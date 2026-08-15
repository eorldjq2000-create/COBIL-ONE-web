"use client"

import React from 'react'
import { MessageSquare, Bell, CreditCard, Settings, LogOut } from 'lucide-react'
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter'
import { NavItem } from './SidebarNavItem'

interface SidebarFooterNavProps {
  pathname: string
  onClose: () => void
  handleLogout: () => void
  t: (key: string) => string
}

export function SidebarFooterNav({
  pathname,
  onClose,
  handleLogout,
  t
}: SidebarFooterNavProps) {
  const localizedRouter = useLocalizedRouter()

  return (
    <div className="shrink-0 p-2.5 border-t-2 border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 space-y-0.5 shadow-lg">
      <button
        onClick={() => { localizedRouter.push('/board/notice'); onClose(); }}
        className="w-full text-left"
      >
        <NavItem 
          href="/board/notice" 
          icon={MessageSquare} 
          label={t('nav.companyNotice')} 
          pathname={pathname} 
          onClose={onClose} 
        />
      </button>
      <button
        onClick={() => { localizedRouter.push('/system-notices'); onClose(); }}
        className="w-full text-left"
      >
        <NavItem 
          href="/system-notices" 
          icon={Bell} 
          label={t('nav.systemNotice')} 
          pathname={pathname} 
          onClose={onClose} 
        />
      </button>
      <div className="my-1 border-t border-neutral-200 dark:border-neutral-800" />
      <button
        onClick={() => { localizedRouter.push('/settings/billing'); onClose(); }}
        className="w-full text-left"
      >
        <NavItem 
          href="/settings/billing" 
          icon={CreditCard} 
          label={t('nav.billing')} 
          pathname={pathname} 
          onClose={onClose} 
        />
      </button>
      <button
        onClick={() => { localizedRouter.push('/settings'); onClose(); }}
        className="w-full text-left"
      >
        <NavItem 
          href="/settings" 
          icon={Settings} 
          label={t('nav.settings')} 
          pathname={pathname} 
          onClose={onClose} 
        />
      </button>
      <button 
        onClick={handleLogout}
        className="w-full flex items-center gap-3.5 px-3 py-2 rounded-xl font-semibold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors text-sm"
      >
        <LogOut className="w-4.5 h-4.5 shrink-0" />
        <span>{t('nav.logout')}</span>
      </button>
    </div>
  )
}

"use client"

import React from 'react'
import { MessageSquare, Bell, CreditCard, Settings, LogOut } from 'lucide-react'
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter'
import { useAuth } from '@/contexts/AuthContext'
import { isBillingAdmin } from '@/components/billing/billingAccessGuard'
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
  const { appUser } = useAuth()
  const canManageBilling = isBillingAdmin(appUser)

  return (
    <div className="shrink-0 p-2.5 border-t-2 border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 space-y-0.5 shadow-lg">
      <button
        onClick={() => { localizedRouter.push('/board/notice'); onClose(); }}
        className="w-full text-left"
      >
        <NavItem 
          href="/board/notice" 
          icon={MessageSquare} 
          label={t('nav.boardNotice')} 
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
      {canManageBilling && (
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
      )}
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
        className="w-full text-left"
      >
        <NavItem 
          href="#" 
          icon={LogOut} 
          label={t('nav.logout')} 
          pathname={pathname} 
          onClose={onClose} 
        />
      </button>
    </div>
  )
}

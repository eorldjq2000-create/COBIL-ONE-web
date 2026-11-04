"use client"

import React from 'react'
import { Lock } from 'lucide-react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { toast } from 'sonner'

export interface NavItemProps {
  href: string
  icon: any
  label: string
  isActive?: boolean
  pathname: string
  onClose: () => void
  isLocked?: boolean
  onLockClick?: (featureName: string) => void
}

export const NavItem = ({ 
  href, 
  icon: Icon, 
  label, 
  isActive, 
  pathname, 
  onClose, 
  isLocked, 
  onLockClick 
}: NavItemProps) => {
  const lang = (useParams()?.lang as string) || 'ko'
  const active = isActive ?? pathname === href
  const localizedHref = href === '#' || /^\/(?:ko|en|ja|zh)(\/|$)/.test(href) ? href : `/${lang}${href.startsWith('/') ? href : `/${href}`}`

  const handleClick = (e: React.MouseEvent) => {
    if (isLocked) {
      e.preventDefault()
      if (onLockClick) {
        onLockClick(label)
      } else {
        toast.error("해당 요금제에서는 지원하지 않는 기능입니다. 플랜을 업그레이드해주세요.")
      }
      return
    }
    onClose()
  }

  return (
    <Link 
      href={localizedHref}
      prefetch={false}
      onClick={handleClick}
      className={`flex items-center gap-3.5 px-4 py-3 rounded-xl text-base font-semibold transition-colors ${
        active 
          ? "bg-blue-50 text-blue-600 dark:bg-blue-900/20 dark:text-blue-400" 
          : "text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800"
      } ${isLocked ? "opacity-50" : ""}`}
    >
      <Icon className="w-5.5 h-5.5 shrink-0" />
      <span className="flex-1 whitespace-normal break-keep leading-tight tracking-tight">{label}</span>
      {isLocked && <Lock className="w-4 h-4 text-neutral-400" />}
    </Link>
  )
}

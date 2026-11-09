"use client"

import React from 'react'
import { X } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import { useParams } from 'next/navigation'
import { useLanguage } from "@/contexts/LanguageContext";

interface SidebarMenuHeaderProps {
  appUser: any
  onClose: () => void
}

export default function SidebarMenuHeader({
  appUser,
  onClose
}: SidebarMenuHeaderProps) {
  const { t, routeLang } = useLanguage();
  const params = useParams();
  const activeLang = (params?.lang as string) || routeLang || 'ko';

  return (
    <div className="px-6 py-4 flex items-center justify-between border-b-2 border-neutral-300 dark:border-neutral-700 shrink-0">
      <Link 
        href={appUser ? `/${activeLang}/dashboard` : `/${activeLang}`} 
        className="flex items-center gap-2" 
        onClick={onClose}
      >
        <Image
          src="/logo_transparent.png"
          alt={t('COBIL 로고')}
          width={150}
          height={40}
          className="h-10 w-auto object-contain dark:brightness-200 dark:contrast-125 dark:drop-shadow-[0_0_8px_rgba(59,130,246,0.5)]"
          priority
        />
      </Link>
      <button 
        onClick={onClose}
        aria-label={t('사이드바 닫기')}
        className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-500"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  )
}

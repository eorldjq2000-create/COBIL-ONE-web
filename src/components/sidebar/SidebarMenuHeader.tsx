"use client"

import React from 'react'
import { X } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'

interface SidebarMenuHeaderProps {
  appUser: any
  onClose: () => void
}

export default function SidebarMenuHeader({
  appUser,
  onClose
}: SidebarMenuHeaderProps) {
  return (
    <div className="px-6 py-4 flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 shrink-0">
      <Link 
        href={appUser ? "/dashboard" : "/"} 
        className="flex items-center gap-2" 
        onClick={onClose}
      >
        <Image
          src="/logo_transparent.png"
          alt="COBIL 로고"
          width={120}
          height={32}
          className="h-8 w-auto object-contain"
          priority
        />
      </Link>
      <button 
        onClick={onClose}
        className="md:hidden p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-500"
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  )
}

"use client"

import React from 'react'
import { X, Box } from 'lucide-react'
import Link from 'next/link'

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
        <div className="p-1.5 bg-blue-600 rounded-lg text-white">
          <Box className="w-6 h-6" />
        </div>
        <span className="font-extrabold text-xl text-neutral-900 dark:text-white tracking-tight">COBIL</span>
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

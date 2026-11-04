'use client'

import React, { useState } from 'react'
import { ChevronDown } from 'lucide-react'

export interface SubmenuItem {
  label: string
  state: boolean
  setState: (val: boolean) => void
}

export interface ModuleCardProps {
  title: string
  id: string
  enabled: boolean
  setEnabled: (val: boolean) => void
  submenus: SubmenuItem[]
  isWide?: boolean
}

export default function ModuleCard({
  title,
  id,
  enabled,
  setEnabled,
  submenus,
  isWide = false,
}: ModuleCardProps) {
  const [isOpen, setIsOpen] = useState(false)

  return (
    <div className={`bg-white/60 dark:bg-neutral-900/60 backdrop-blur-xl p-5 rounded-2xl border border-white/40 dark:border-neutral-700/50 shadow-xs transition-all duration-300 hover:shadow-md ${isWide ? 'md:col-span-2' : ''} flex flex-col`}>
      <div className="flex items-center justify-between pb-3 border-b border-neutral-200/50 dark:border-neutral-700/50">
        <div>
          <h3 className="font-bold text-neutral-900 dark:text-white text-base">{title}</h3>
          <p className="text-xs text-neutral-500">{id}</p>
        </div>
        <label htmlFor={`toggle-module-${id}`} className="relative inline-flex items-center cursor-pointer">
          <input id={`toggle-module-${id}`} type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="sr-only peer" />
          <div className="w-11 h-6 bg-neutral-200/80 dark:bg-neutral-700/80 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-neutral-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-neutral-500 peer-checked:bg-blue-600/90 shadow-inner"></div>
        </label>
      </div>

      <div className={`mt-4 flex-1 transition-opacity duration-200 ${!enabled ? 'opacity-40 pointer-events-none' : ''}`}>
        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="w-full flex items-center justify-between py-2 px-3 rounded-lg bg-white/40 dark:bg-neutral-800/40 hover:bg-white/60 dark:hover:bg-neutral-800/60 transition-colors border border-transparent hover:border-neutral-200/50 dark:hover:border-neutral-700/50"
        >
          <span className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider block">세부 메뉴 제어</span>
          <ChevronDown className={`w-4 h-4 text-neutral-400 transition-transform duration-300 ${isOpen ? 'rotate-180' : ''}`} />
        </button>

        <div className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 overflow-hidden transition-all duration-300 ease-in-out ${isOpen ? 'mt-3 opacity-100 max-h-[500px]' : 'max-h-0 opacity-0'}`}>
          {submenus.map((sub, idx) => (
            <div key={idx} className="flex items-center justify-between text-xs bg-white/80 dark:bg-neutral-900/80 backdrop-blur-md border border-neutral-200/60 dark:border-neutral-700/60 hover:border-blue-300 dark:hover:border-blue-500/50 transition-colors p-2.5 rounded-xl shadow-xs">
              <span className="text-neutral-700 dark:text-neutral-300 font-medium">{sub.label}</span>
              <input type="checkbox" disabled={!enabled} checked={sub.state} onChange={(e) => sub.setState(e.target.checked)} className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4 cursor-pointer bg-white/50 dark:bg-neutral-800/50 border-neutral-300 dark:border-neutral-600" />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
